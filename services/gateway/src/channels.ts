/**
 * Redis pub/sub channel contract — the single source of truth for the
 * real-time bus, shared in spirit with the publisher (services/aggregation).
 *
 * The aggregation service PUBLISHes JSON-stringified `PushEvent` envelopes to
 * these channels as new items and ticks land; the gateway SUBSCRIBEs, validates,
 * and fans them out to connected WebSocket/SSE clients.
 *
 * Message format on every channel: `JSON.stringify(PushEvent)` where
 *   PushEvent = { type: "item"; item: NewsItem }
 *             | { type: "ticker"; ticks: MarketTick[] }
 * A publisher MAY use either channel for either event type; the gateway routes
 * purely on the parsed envelope's `type`, so the split is organisational only.
 */

/** New feed items (articles, tweets) are published here. */
export const CHANNEL_FEED = "velocity:feed";

/** Market ticker updates are published here. */
export const CHANNEL_TICKER = "velocity:ticker";

/** Every channel the gateway subscribes to. */
export const SUBSCRIBED_CHANNELS: readonly string[] = [
  CHANNEL_FEED,
  CHANNEL_TICKER,
];
