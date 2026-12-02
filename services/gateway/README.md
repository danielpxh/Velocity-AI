# services/gateway

API gateway + push server. Serves `GET /feed` (REST, cursor pagination, `?sector=` filter), streams `PushEvent`s over WebSocket/SSE, fans out newly ingested items via Redis pub/sub, caches hot feeds, and sends push notifications.

**Owner:** `velocity-platform-engineer`

See [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) §4.
