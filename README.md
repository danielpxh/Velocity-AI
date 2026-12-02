# Velocity AI

Real-time news aggregation across every sector — finance, tech, gaming, sports, world, crypto — in one place. Velocity pulls from RSS/Atom feeds, news APIs, X/Twitter, Reddit, and market data providers, normalises everything into a single schema, classifies and summarises it with AI, then pushes it live to iOS, Android, web, and desktop clients.

## Why

News is fragmented. You check MSN for markets, X for real-time takes, Reddit for community signal, a dozen sites for everything else. Velocity collapses that into one ranked, real-time feed.

## Monorepo layout

```
velocity/
├── apps/
│   ├── mobile/        # React Native (iOS, Android, + RN Web for desktop)
│   └── web/           # Web SPA
├── services/
│   ├── aggregation/   # Ingestion: polling, WebSocket streams, webhooks, dedup, normalise
│   ├── processing/    # Classifier, summariser, deduplicator, ranker
│   └── gateway/       # REST + WebSocket/SSE API + push server
├── packages/
│   └── schema/        # Shared article schema + TypeScript types
├── docs/              # Architecture, data model, roadmap
└── infra/             # Docker, env, deployment config
```

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — the 4-layer stack (Sources → Ingestion → Processing → Delivery)
- [Data model](docs/DATA_MODEL.md) — the normalised article schema
- [Roadmap](docs/ROADMAP.md) — build priority order
- [Tech team](docs/TEAM.md) — the custom agents hired for this project

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| Aggregation backend | Node.js (TypeScript) | Cheap concurrent HTTP + WS connections |
| Database | PostgreSQL + pgvector | Full-text search + semantic similarity |
| Cache / pub-sub | Redis | Hot feed TTL + real-time fan-out |
| Mobile / desktop | React Native (+ RN Web) | One codebase across platforms |
| Real-time | WebSocket + SSE | Low-latency push without polling |
| AI summariser | Claude Haiku via API | Fast, cheap one-line digests |

## Getting started

Work through the [roadmap](docs/ROADMAP.md) in order. Phase 1 is RSS + NewsAPI → normalised DB → REST endpoint → basic feed UI.
