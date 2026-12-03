/**
 * `useMarkets` — owns market-tick state for the Markets screen.
 *
 * Loads the latest ticks from `GET /markets` on mount and exposes
 * loading / refreshing / error state plus a `refresh` action. All data access
 * goes through the typed API client; the hook never calls `fetch` itself. The
 * in-flight request is aborted when the component unmounts so a late response
 * can't set state on a torn-down screen.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import type { MarketTick } from "@velocity/schema";
import { ApiError, fetchMarkets } from "../api/index.js";

export interface UseMarketsResult {
  readonly ticks: readonly MarketTick[];
  /** First load in progress. */
  readonly isLoading: boolean;
  /** Pull-to-refresh in progress. */
  readonly isRefreshing: boolean;
  readonly error: string | null;
  refresh: () => void;
}

function toMessage(err: unknown): string {
  if (err instanceof ApiError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return "Something went wrong loading markets.";
}

export function useMarkets(): UseMarketsResult {
  const [ticks, setTicks] = useState<readonly MarketTick[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef<boolean>(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  const load = useCallback(async (mode: "initial" | "refresh") => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    const { signal } = controller;

    if (mode === "refresh") {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setError(null);

    try {
      const next = await fetchMarkets(signal);
      if (!mountedRef.current || signal.aborted) {
        return;
      }
      setTicks(next);
    } catch (err) {
      if (signal.aborted || !mountedRef.current) {
        return;
      }
      setError(toMessage(err));
    } finally {
      if (mountedRef.current && !signal.aborted) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void load("initial");
  }, [load]);

  const refresh = useCallback(() => {
    void load("refresh");
  }, [load]);

  return { ticks, isLoading, isRefreshing, error, refresh };
}
