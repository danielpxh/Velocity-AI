# services/gateway

API gateway + push server. Serves the REST feed, streams `PushEvent`s over
WebSocket/SSE, fans out newly ingested items via Redis pub/sub, and handles the
Phase 7 personalisation writes (read tracking + device registration).

**Owner:** `velocity-platform-engineer`

See [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) §4.

## Configuration

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | yes | Postgres connection (feed reads + personalisation writes). |
| `REDIS_URL` | yes | Pub/sub subscription for live push fan-out. |
| `PORT` | no (default 4000) | HTTP listen port. |
| `FCM_SERVER_KEY` | no | Enables the FCM push transport; no-op notifier when unset. |
| `WEB_PUSH_VAPID_PUBLIC_KEY` / `WEB_PUSH_VAPID_PRIVATE_KEY` | no | Reserved for the web-push transport. |

## API

### `GET /health`
Liveness + DB connectivity + push hub stats. `200` when healthy, `503` when the
DB is unreachable.

### `GET /feed`
Returns a [`FeedResponse`](../../packages/schema/src/index.ts) (`items`,
`ticker`, optional `nextCursor`).

| Query param | Notes |
|---|---|
| `sector` | Optional. One of `finance, tech, gaming, sports, world, crypto`. |
| `limit` | Optional, 1–100 (default 30). |
| `cursor` | Optional opaque pagination cursor from a previous `nextCursor`. |
| `userId` | Optional. When present, the feed is **personalised** (Phase 7): a recent window is re-ranked by the user's interest affinity (recency + engagement + sector affinity) and same-story clusters collapse to one card. |

The chronological feed is ordered `(timestamp DESC, id DESC)`; the personalised
feed is ordered by `rankScore DESC`. Each path uses its own cursor format, so a
cursor from one must not be passed to the other. Invalid parameters return `400`.

### `GET /markets`
Latest market ticks for the ticker strip: `{ "ticker": MarketTick[] }`.

### `POST /reads`  *(Phase 7)*
Records that a user read an item and folds the signal into their interest
profile.

```jsonc
// request body
{ "userId": "string", "itemId": "uuid" }
// 200 response
{ "status": "ok", "sector": "tech", "weights": { "tech": 0.57, ... } }
```
`400` on invalid input, `404` when `itemId` is unknown.

### `POST /devices`  *(Phase 7)*
Registers a device push token for notifications.

```jsonc
// request body
{ "userId": "string", "token": "string", "platform": "apns" | "fcm" | "webpush" }
// 201 response
{ "status": "ok" }
```
`400` on invalid input. Idempotent on `token`.

### `GET /stream/ws` · `GET /stream/sse`
Live push. Each message is a `PushEvent` (`{ type: "item", item }` or
`{ type: "ticker", ticks }`) fanned out from the Redis bus.
