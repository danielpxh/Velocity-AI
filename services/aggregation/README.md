# services/aggregation

Ingestion service. Pulls from RSS/Atom, news APIs, X/Twitter filtered stream, Reddit, and finance providers; deduplicates; and normalises every item into the `@velocity/schema` `NewsItem` shape before writing to the database.

**Owner:** `velocity-aggregation-engineer`

See [docs/ARCHITECTURE.md](../../docs/ARCHITECTURE.md) §2 and [docs/DATA_MODEL.md](../../docs/DATA_MODEL.md).
