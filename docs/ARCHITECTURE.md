# Velocity AI — Architecture

A central aggregation service pulls from every source on its own schedule, normalises everything into one schema, then fans it out to clients in real time. Four layers.

```
┌─────────────────────────────────────────────────────────────────────┐
│ SOURCES                                                               │
│  RSS/Atom   │  News APIs   │  X/Twitter   │  Reddit    │  Finance     │
│  BBC, CNN,  │  NewsAPI,    │  Real-time   │  r/news,   │  Yahoo,      │
│  TechCrunch │  GNews,GDELT │  tweets      │  r/finance │  AlphaVantage│
└──────┬───────────┬──────────────┬──────────────┬────────────┬────────┘
       ▼           ▼              ▼              ▼            ▼
┌─────────────────────────────────────────────────────────────────────┐
│ INGESTION — Aggregation service                                       │
│  Polling (cron) + WebSocket (filtered stream) + Webhooks              │
│  Dedup by URL hash + headline similarity · Normalise to one schema    │
└──────────────────────────────┬────────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ PROCESSING                                                            │
│  Classifier    │  Summariser   │  Deduplicator   │  Ranker           │
│  tag by sector │  AI one-line  │  cluster same   │  recency +        │
│                │  digest       │  story          │  engagement + fit │
│                                                                       │
│  Article DB (PostgreSQL)  │  Cache (Redis)  │  Pub/Sub bus           │
└──────────────────────────────┬────────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ DELIVERY — API gateway + push server                                  │
│  REST for fetch · WebSocket for live · SSE for lightweight stream     │
└──────────────────────────────┬────────────────────────────────────────┘
                               ▼
┌─────────────────────────────────────────────────────────────────────┐
│ CLIENT                                                                │
│  iOS/Android (RN) │ Web app │ Desktop (Tauri) │ Notifications(APNs/FCM)│
└─────────────────────────────────────────────────────────────────────┘
      ▲                                                                  │
      └──────────────── User prefs / interests (feedback loop) ─────────┘
```

## 1. Sources

| Source | Mechanism | Covers | Cost |
|---|---|---|---|
| RSS / Atom | Poll on cron (1–5 min) | BBC, CNN, TechCrunch, most traditional media | ~free |
| News APIs | REST + webhooks | NewsAPI, GNews, GDELT managed firehose | tiered |
| X / Twitter | Filtered Stream (WebSocket) | Real-time tweets from tracked accounts/keywords | paid tier |
| Reddit | API poll | r/news, r/finance, community signal | free tier |
| Finance | REST poll | Yahoo Finance, Alpha Vantage — indices, crypto, forex | tiered |

## 2. Ingestion — Aggregation service

A single service runs three intake modes concurrently:

- **Polling** — cron jobs hit RSS feeds and REST APIs every 1–5 min.
- **Streaming** — a persistent WebSocket to Twitter's filtered stream delivers tweets the moment they post.
- **Webhooks** — supported APIs push new items directly.

Every item is **deduplicated** (URL hash + headline similarity) and **normalised** into the common schema before it hits the database. See [DATA_MODEL.md](DATA_MODEL.md).

## 3. Processing

- **Classifier** — tags each item by sector (Finance, Tech, Gaming, Sports, World, Crypto). Deterministic weighted-keyword scoring, with an LLM escalation path for low-confidence items.
- **Summariser** — an AI model generates a one-line digest (Claude Haiku: fast, cheap), with a deterministic offline fallback when no API key is configured.
- **Deduplicator** — clusters the same story reported by multiple sources into one card via headline-token similarity, assigning a shared `clusterId`.
- **Ranker** — scores by recency + engagement + user interest affinity, and collapses same-story clusters for the personalised feed.

Storage: **PostgreSQL + pgvector** (full-text today; the pgvector column is reserved for embedding-based semantic clustering). **Redis** caches hot feeds with short TTLs and runs the **pub/sub bus** that broadcasts new items to every connected client.

## 4. Delivery

- **REST** — initial page loads and pagination.
- **WebSocket** — the live stream; new articles push instantly.
- **SSE** — a lightweight alternative for clients that only consume.

A pub/sub bus (Redis Pub/Sub now, Kafka if scale demands) fans out the moment new items land.

## Feedback loop

Client reading history feeds back into **user prefs / interests**, which the
ranker uses to personalise the "For you" feed. A client reports reads to
`POST /reads`; the gateway appends a `read_event` and updates the user's
`InterestProfile`, which `GET /feed?userId=` then reads to re-rank. Out-of-app
alerts go through registered device tokens (`POST /devices`).
