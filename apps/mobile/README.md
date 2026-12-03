# apps/mobile

React Native client for iOS, Android, and desktop (via React Native Web),
built with Expo. The Briefed feed, live market ticker, article/tweet cards,
Markets tab, and bottom navigation. Consumes the gateway REST API and (from a
later phase) subscribes to the live WebSocket/SSE stream.

**Owner:** `velocity-client-engineer`

## Phase 1 — Briefed feed

The feed screen is live: header + Live badge, search bar (placeholder), sector
tabs (For you / Finance / Tech / Gaming), the market ticker strip (empty in
Phase 1), an infinite-scroll feed of article/tweet cards, and the five-tab
bottom nav (Feed live; Markets / Saved / Alerts / Settings are stubs).

## Run

```sh
npm run start   # Expo dev server (choose a platform)
npm run web     # web (React Native Web)
npm run ios     # iOS simulator
npm run android # Android emulator
npm run typecheck
```

## Configuration

The gateway base URL comes from `EXPO_PUBLIC_API_BASE_URL` and defaults to
`http://localhost:4000`. Set it in a `.env` or the shell before starting.

## Layout

- `src/config.ts` — client config (gateway base URL).
- `src/theme/` — dark-theme design tokens (colour, spacing, radius, type).
- `src/api/` — the typed gateway client (`fetchFeedPage`, `fetchNextFeedPage`).
- `src/hooks/useFeed.ts` — feed state: first page, infinite scroll, refresh.
- `src/components/` — small presentational components and the `FeedCard`
  dispatcher that picks a card by `NewsItem.kind`.
- `src/screens/FeedScreen.tsx` — the Briefed screen composition.
- `src/lib/relativeTime.ts` — "2m ago" / "3h ago" formatting.

All data types come from `@velocity/schema`; this app never redefines them.
