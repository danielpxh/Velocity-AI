/**
 * `useFeed` — owns feed state for the Briefed screen.
 *
 * Loads the first page for the active sector, appends pages on demand via the
 * `nextCursor`, and exposes loading / refreshing / error / exhausted state. A
 * sector of `null` means the personalised "For you" feed (no filter).
 *
 * All data access goes through the typed API client; the hook never calls
 * `fetch` itself. In-flight requests are aborted when the sector changes or
 * the component unmounts so stale pages can't land out of order.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { MarketTick, NewsItem, Sector } from "@velocity/schema";
import { ApiError, fetchFeedPage, fetchNextFeedPage } from "../api/index.js";

/** `null` = the personalised "For you" feed. */
export type FeedFilter = Sector | null;

export interface UseFeedResult {
  readonly items: readonly NewsItem[];
  /** Latest market ticks carried by the feed response; refreshes with it. */
  readonly ticker: readonly MarketTick[];
  readonly sector: FeedFilter;
  /** First-page load in progress. */
  readonly isLoading: boolean;
  /** Pull-to-refresh in progress. */
  readonly isRefreshing: boolean;
  /** Next-page load in progress. */
  readonly isLoadingMore: boolean;
  /** No further pages available. */
  readonly isExhausted: boolean;
  readonly error: string | null;
  setSector: (sector: FeedFilter) => void;
  loadMore: () => void;
  refresh: () => void;
}

function toMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "Something went wrong loading the feed.";
}

function sectorOptions(sector: FeedFilter): { sector?: Sector } {
  return sector !== null ? { sector } : {};
}

export function useFeed(initialSector: FeedFilter = null): UseFeedResult {
  const [sector, setSectorState] = useState<FeedFilter>(initialSector);
  const [items, setItems] = useState<readonly NewsItem[]>([]);
  const [ticker, setTicker] = useState<readonly MarketTick[]>([]);
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [isExhausted, setIsExhausted] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  // Aborts the most recent request when a new load starts or on unmount.
  const abortRef = useRef<AbortController | null>(null);
  // Guards against setState after unmount.
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const startRequest = useCallback((): AbortSignal => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    return controller.signal;
  }, []);

  const loadFirstPage = useCallback(
    async (target: FeedFilter, mode: "initial" | "refresh") => {
      const signal = startRequest();
      if (mode === "refresh") {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setError(null);

      try {
        const page = await fetchFeedPage(sectorOptions(target), signal);
        if (!mountedRef.current || signal.aborted) {
          return;
        }
        setItems(page.items);
        setTicker(page.ticker);
        setCursor(page.nextCursor);
        setIsExhausted(page.nextCursor === undefined);
      } catch (err) {
        if (signal.aborted || !mountedRef.current) {
          return;
        }
        setError(toMessage(err));
        setItems([]);
        setCursor(undefined);
        setIsExhausted(true);
      } finally {
        if (mountedRef.current && !signal.aborted) {
          setIsLoading(false);
          setIsRefreshing(false);
        }
      }
    },
    [startRequest],
  );

  // Reload whenever the sector changes (and on first mount).
  useEffect(() => {
    void loadFirstPage(sector, "initial");
  }, [sector, loadFirstPage]);

  const setSector = useCallback(
    (next: FeedFilter) => {
      setSectorState((prev) => (prev === next ? prev : next));
    },
    [],
  );

  const refresh = useCallback(() => {
    void loadFirstPage(sector, "refresh");
  }, [loadFirstPage, sector]);

  const loadMore = useCallback(() => {
    if (
      cursor === undefined ||
      isExhausted ||
      isLoadingMore ||
      isLoading ||
      isRefreshing
    ) {
      return;
    }

    const activeCursor = cursor;
    const target = sector;
    const signal = abortRef.current?.signal;
    // loadMore reuses the current controller's signal if present, else a fresh
    // one, so switching sectors mid-scroll cancels pending pages.
    const controller = signal && !signal.aborted ? null : new AbortController();
    const effectiveSignal = signal && !signal.aborted ? signal : controller?.signal;

    setIsLoadingMore(true);

    void (async () => {
      try {
        const page = await fetchNextFeedPage(
          activeCursor,
          sectorOptions(target),
          effectiveSignal,
        );
        if (!mountedRef.current || target !== sector) {
          return;
        }
        setItems((prev) => mergeItems(prev, page.items));
        setCursor(page.nextCursor);
        setIsExhausted(page.nextCursor === undefined);
      } catch (err) {
        if (!mountedRef.current || target !== sector) {
          return;
        }
        setError(toMessage(err));
      } finally {
        if (mountedRef.current) {
          setIsLoadingMore(false);
        }
      }
    })();
  }, [cursor, isExhausted, isLoadingMore, isLoading, isRefreshing, sector]);

  return {
    items,
    ticker,
    sector,
    isLoading,
    isRefreshing,
    isLoadingMore,
    isExhausted,
    error,
    setSector,
    loadMore,
    refresh,
  };
}

/** Append new items, skipping any id already present (push-safe merge). */
function mergeItems(
  existing: readonly NewsItem[],
  incoming: readonly NewsItem[],
): readonly NewsItem[] {
  if (incoming.length === 0) {
    return existing;
  }
  const seen = new Set(existing.map((item) => item.id));
  const fresh = incoming.filter((item) => !seen.has(item.id));
  return fresh.length === 0 ? existing : [...existing, ...fresh];
}
