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
---

# Phases 8+ — Proposed

Phases 1–7 are shipped. The next phases below extend that base. They are
ordered by a mix of leverage and how much groundwork already exists in the
codebase; each is still shippable on its own. Rationale notes cite what mature
news/aggregator products (Google News, Feedly, Ground News, Readwise Reader,
Welcome.AI) ship in 2026 and what Velocity already stubs out.

## Phase 8 — Semantic search & clustering
Embeddings over the reserved `pgvector` column. Owner: `velocity-ai-engineer`
(+ `velocity-platform-engineer` for the query endpoint).
- [ ] Embed each `NewsItem` (title + summary) on ingestion into a `pgvector`
      column; backfill existing rows. (The column is already reserved in
      DATA_MODEL / schema.sql but unused.)
- [ ] Upgrade same-story clustering from token-Jaccard to embedding cosine
      similarity, catching same-story items that share little headline
      vocabulary.
- [ ] `GET /search?q=` — hybrid search fusing Postgres full-text (already
      indexed) and vector similarity with Reciprocal Rank Fusion, which the
      research consistently rates well above either method alone.

## Phase 9 — Save, read-later & history
Let users keep and revisit items. Owner: `velocity-platform-engineer` (API +
tables) with `velocity-client-engineer` (UI).
- [ ] `saved_item` table + `POST /saved` / `DELETE /saved/:id` / `GET /saved`.
- [ ] Read-history view backed by the existing `read_event` table
      (`GET /history`).
- [ ] Client: bookmark affordance on cards, plus "Saved" and "History" screens.
- [ ] Offline cache of saved items on the client (commute reading — a baseline
      expectation for modern news apps).

## Phase 10 — Daily digest & "Catch me up"
On-demand and scheduled briefings. Owner: `velocity-ai-engineer` (briefing
generation) + `velocity-platform-engineer` (scheduling + delivery).
- [ ] `GET /digest?userId=` — a Claude Haiku briefing over the top ranked
      items since the user's last visit, written as a short multi-item summary
      (distinct from the existing per-item one-liners).
- [ ] Scheduled morning digest delivered via the existing notifier / device
      tokens; user picks the delivery time.
- [ ] Reuse the `PushNotifier` + `device_token` infra from Phase 7.

## Phase 11 — Source transparency & perspectives
Make the cluster a feature, not just dedup. Owner: `velocity-aggregation-engineer`
(source metadata) + `velocity-client-engineer` (UI).
- [ ] Per-source metadata (outlet, ownership, a bias/lean rating sourced from a
      third-party dataset) attached to `ItemSource`.
- [ ] Cluster detail: "N sources covering this story" using the existing
      `clusterId`, showing how different outlets frame the same event
      (Ground News's core differentiator).
- [ ] Optional "blindspot" surfacing: stories covered heavily by one lean and
      little by another.

## Phase 12 — Accounts, auth & platform hardening
Turn the opaque `userId` into real accounts and finish deferred transports.
Owner: `velocity-platform-engineer`.
- [ ] Real user accounts + auth (OAuth / email); migrate the opaque
      client-supplied `userId` to an authenticated subject. (The schema was
      built ready for a users table to reference.)
- [ ] Complete the APNs and web-push transports behind the existing
      `PushNotifier` interface (Phase 7 shipped FCM + no-op placeholders).
- [ ] Build out `apps/web` (currently a README only) on the shared
      `@velocity/schema` + gateway API.
- [ ] Hot-feed Redis caching with short TTLs for `GET /feed` (ARCHITECTURE §3
      describes this cache; not yet implemented).
