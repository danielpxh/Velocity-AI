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

## Phase 2 — Sectors
Sector classification + tab filtering.
- [ ] Classifier tags items by sector
- [ ] `GET /feed?sector=` filtering
- [ ] Sector tabs in UI (For you, Finance, Tech, Gaming, …)

## Phase 3 — Markets
Market data ticker strip.
- [ ] Yahoo Finance / Alpha Vantage connector → `MarketTick`
- [ ] Ticker strip component (S&P 500, BTC, AAPL, NVDA…)
- [ ] Markets tab (indices, crypto, forex, finance news)

## Phase 4 — Real-time tweets
Twitter/X filtered stream integration.
- [ ] Persistent WebSocket to filtered stream
- [ ] Tweet card type (avatar + handle, distinct from articles)

## Phase 5 — Live push
WebSocket push for live updates.
- [ ] Redis pub/sub bus
- [ ] WebSocket + SSE delivery from gateway
- [ ] Client subscribes; new items appear without refresh

## Phase 6 — AI layer
Summarisation + deduplication clustering.
- [ ] Claude Haiku one-line summaries
- [ ] Same-story clustering across sources

## Phase 7 — Personalisation
Interest weights from reading history.
- [ ] Track reads → update `InterestProfile`
- [ ] Ranker weights "For you" by affinity
- [ ] Notifications (APNs / FCM / web push)
