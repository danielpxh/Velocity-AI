# Velocity AI — Tech Team

The team is a set of custom Kiro agents, each owning one slice of the stack. Invoke an agent by name with the `invoke_sub_agent` tool (Autopilot mode) to delegate work in its area. Configs live in `.kiro/agents/`.

| Agent | Role | Owns | Phases |
|---|---|---|---|
| `velocity-aggregation-engineer` | Backend Aggregation Engineer | `services/aggregation`, source connectors, normalisation, dedup | 1, 2, 4 |
| `velocity-ai-engineer` | AI / ML Engineer | `services/processing` — classifier, summariser, clusterer, ranker | 2, 6, 7 |
| `velocity-platform-engineer` | Real-time & Platform Engineer | `services/gateway`, `infra/` — REST, WS/SSE push, Redis pub/sub, Docker, deploy | 3, 5 |
| `velocity-client-engineer` | Mobile & Client Engineer | `apps/mobile`, `apps/web` — feed UI, ticker, cards, Markets tab, live stream | 1, 3, 4, 5 |

## Who does what, by layer

- **Sources → Ingestion** → `velocity-aggregation-engineer`
- **Processing (AI)** → `velocity-ai-engineer`
- **Delivery (gateway, push, infra)** → `velocity-platform-engineer`
- **Clients (mobile, web, desktop)** → `velocity-client-engineer`

All four agree on one contract: the `@velocity/schema` package. Any change to the shared shape is a cross-team decision — propose it in the schema package rather than redefining types locally.

## Suggested kickoff (Phase 1)

1. `velocity-aggregation-engineer` — RSS poller + NewsAPI connector → normalise to `NewsItem` → write to Postgres with dedup.
2. `velocity-platform-engineer` — `GET /feed` returning `FeedResponse`; Docker Compose for Postgres + Redis; `.env.example`.
3. `velocity-client-engineer` — Briefed feed screen rendering article cards from `GET /feed`.
