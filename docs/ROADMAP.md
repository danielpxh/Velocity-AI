# Velocity AI — Roadmap

Build in priority order. Each phase is shippable on its own.

## Phase 1 — Foundation feed ✅
RSS + NewsAPI aggregation → normalised DB → REST endpoint → basic feed UI.
- [x] Aggregation service skeleton with RSS poller
- [x] NewsAPI connector
- [x] Normalise to `NewsItem` schema + dedup by URL hash
- [x] PostgreSQL storage + full-text index
- [x] `GET /feed` REST endpoint
- [x] Mobile feed screen rendering article cards

## Phase 2 — Sectors ✅
Sector classification + tab filtering.
- [x] Classifier tags items by sector (deterministic classifier in `services/processing`; LLM escalation hook dormant until Phase 6)
- [x] `GET /feed?sector=` filtering
- [x] Sector tabs in UI (For you, Finance, Tech, Gaming, …)

## Phase 3 — Markets ✅
Market data ticker strip.
- [x] Alpha Vantage connector → `MarketTick` (indices via SPY/QQQ/DIA proxies, AAPL, NVDA, BTC)
- [x] Ticker strip component (S&P 500, BTC, AAPL, NVDA…) — live from `FeedResponse.ticker`
- [x] Markets tab (indices + finance news; crypto/forex/commodities stubbed)

## Phase 4 — Real-time tweets ✅
Twitter/X filtered stream integration.
- [x] Persistent connection to the X API v2 filtered stream (NDJSON, auto-reconnect + backoff)
- [x] Tweet card type (avatar + handle, distinct from articles) — already shipped in Phase 1, now fed by live tweets
- [x] Rule sync + engagement score from public metrics

## Phase 5 — Live push ✅
WebSocket push for live updates.
- [x] Redis pub/sub bus (aggregation publishes, gateway subscribes)
- [x] WebSocket + SSE delivery from gateway (`/stream/ws`, `/stream/sse`)
- [x] Client subscribes; new items prepend and the ticker updates without refresh

## Phase 6 — AI layer ✅
Summarisation + deduplication clustering.
- [x] Claude Haiku one-line summaries (`services/processing` summariser stage; `claude-haiku-5-5`, deterministic offline fallback, wired into ingestion before insert/publish)
- [x] Same-story clustering across sources (token-Jaccard clusterer assigns `clusterId`; LLM classifier escalation hook now wired for low-confidence items)

## Phase 7 — Personalisation ✅
Interest weights from reading history.
- [x] Track reads → update `InterestProfile` (`POST /reads`; interest learner in `services/processing/ranker`; `read_event` + `interest_profile` tables)
- [x] Ranker weights "For you" by affinity (`GET /feed?userId=` re-ranks a recent window by recency + engagement + sector affinity, collapsing clusters)
- [x] Notifications (APNs / FCM / web push) (`POST /devices` + `device_token` table; `PushNotifier` with an FCM transport and a no-op default)
