# infra

Local dev and single-host deployment infrastructure for Velocity AI.

**Owner:** `velocity-platform-engineer`

## Stack

`docker-compose.yml` runs the whole system:

| Service       | Image / source              | Role |
|---------------|-----------------------------|------|
| `postgres`    | `pgvector/pgvector:pg16`    | Normalised item store + market ticks + Phase 7 personalisation tables. pgvector is reserved for future semantic clustering. |
| `redis`       | `redis:7.4-alpine`          | Hot-feed cache + pub/sub bus between aggregation and gateway. |
| `gateway`     | root `Dockerfile`           | REST API (`/feed`, `/markets`, `/reads`, `/devices`) + WebSocket/SSE push. |
| `aggregation` | root `Dockerfile`           | Ingestion + Phase 6 enrichment (classify → summarise → cluster), on a scheduler loop. Also runs the idempotent DB migration each pass. |

The three Node services share one multi-stage image built from the repo-root
`Dockerfile`; each container overrides the command. Building a single image
keeps the npm-workspace `@velocity/*` package links resolvable.

## Running

From the repo root (requires Docker):

```sh
cp .env.example .env     # fill in any secrets you have; all are optional
docker compose -f infra/docker-compose.yml up --build
```

The gateway listens on `http://localhost:4000`. The aggregation scheduler
starts ingesting immediately and repeats every `INGEST_INTERVAL_SECONDS`
(default 300).

## Configuration & secrets

All secrets come from a repo-root `.env` (git-ignored; see `.env.example`).
Every third-party credential is **optional** — the stack runs end to end
without any of them, degrading gracefully:

- `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` — Phase 6 AI summaries + LLM
  classifier escalation. Unset → deterministic one-line digests and no
  escalation.
- `FCM_SERVER_KEY`, `WEB_PUSH_VAPID_*` — Phase 7 push notifications. Unset →
  the notifier is a no-op.
- `NEWSAPI_KEY`, `ALPHA_VANTAGE_KEY`, `TWITTER_BEARER_TOKEN` — source
  connectors. Unset → that connector is skipped.

`DATABASE_URL` and `REDIS_URL` are set to the in-network service names
(`postgres`, `redis`) inside compose, overriding the `localhost` defaults in
`.env.example` that are meant for running a service directly on the host.

The dev credentials in this compose file are local-only and must never be
reused outside local development.
