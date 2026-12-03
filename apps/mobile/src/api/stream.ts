/**
 * Real-time stream client.
 *
 * Subscribes to the gateway's WebSocket push endpoint (`/stream/ws`) and
 * surfaces each validated `PushEvent` through a callback. React Native ships a
 * global `WebSocket` on iOS, Android, and web, so this one implementation works
 * across every target.
 *
 * Resilience: the socket reconnects automatically with exponential backoff and
 * jitter. On reconnect the consumer should re-fetch the feed via REST to close
 * any gap (events missed while disconnected are not replayed). Malformed
 * messages are ignored, never thrown.
 */

import type { MarketTick, NewsItem, PushEvent } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";
import { config } from "../config.js";

export interface StreamHandlers {
  /** A new feed item arrived. */
  readonly onItem?: (item: NewsItem) => void;
  /** The market ticker updated. */
  readonly onTicker?: (ticks: readonly MarketTick[]) => void;
  /** Connection opened (or reopened after a drop). */
  readonly onOpen?: () => void;
  /** Connection closed; a reconnect is scheduled unless stopped. */
  readonly onClose?: () => void;
}

const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 30_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Shallow structural check of a NewsItem — the fields the UI reads. */
function isNewsItem(value: unknown): value is NewsItem {
  if (!isRecord(value)) {
    return false;
  }
  const kindOk =
    value["kind"] === "article" ||
    value["kind"] === "tweet" ||
    value["kind"] === "market";
  const sectorOk =
    isString(value["sector"]) &&
    (SECTORS as readonly string[]).includes(value["sector"]);
  return (
    isString(value["id"]) &&
    kindOk &&
    isString(value["title"]) &&
    isString(value["url"]) &&
    isRecord(value["source"]) &&
    isString((value["source"] as Record<string, unknown>)["name"]) &&
    sectorOk &&
    isString(value["timestamp"])
  );
}

function isMarketTick(value: unknown): value is MarketTick {
  return (
    isRecord(value) &&
    isString(value["symbol"]) &&
    isFiniteNumber(value["price"]) &&
    isFiniteNumber(value["changePct"]) &&
    isString(value["asOf"])
  );
}

/** Parse and validate a raw socket message into a PushEvent, or undefined. */
export function parsePushEvent(raw: string): PushEvent | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!isRecord(parsed)) {
    return undefined;
  }
  if (parsed["type"] === "item" && isNewsItem(parsed["item"])) {
    return { type: "item", item: parsed["item"] };
  }
  if (parsed["type"] === "ticker") {
    const ticks = parsed["ticks"];
    if (Array.isArray(ticks) && ticks.every(isMarketTick)) {
      return { type: "ticker", ticks };
    }
  }
  return undefined;
}

/** Derive the ws(s):// stream URL from the configured http(s) base URL. */
function streamUrl(): string {
  const base = config.apiBaseUrl;
  const wsBase = base.replace(/^http/, "ws");
  return `${wsBase}/stream/ws`;
}

/**
 * A reconnecting WebSocket subscription to the gateway push stream. Call
 * `start()` to connect and `stop()` to tear down. Safe to create once per
 * screen and dispose on unmount.
 */
export class StreamClient {
  private readonly handlers: StreamHandlers;
  private socket: WebSocket | undefined;
  private attempt = 0;
  private stopped = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | undefined;

  constructor(handlers: StreamHandlers) {
    this.handlers = handlers;
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.reconnectTimer !== undefined) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = undefined;
    }
    if (this.socket !== undefined) {
      // Detach handlers before closing so the close doesn't schedule a retry.
      this.socket.onclose = null;
      this.socket.onerror = null;
      this.socket.onmessage = null;
      this.socket.onopen = null;
      try {
        this.socket.close();
      } catch {
        // ignore
      }
      this.socket = undefined;
    }
  }

  private connect(): void {
    if (this.stopped) {
      return;
    }
    let socket: WebSocket;
    try {
      socket = new WebSocket(streamUrl());
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.socket = socket;

    socket.onopen = (): void => {
      this.attempt = 0;
      this.handlers.onOpen?.();
    };

    socket.onmessage = (event: WebSocketMessageEvent): void => {
      if (typeof event.data !== "string") {
        return;
      }
      const push = parsePushEvent(event.data);
      if (push === undefined) {
        return;
      }
      if (push.type === "item") {
        this.handlers.onItem?.(push.item);
      } else {
        this.handlers.onTicker?.(push.ticks);
      }
    };

    socket.onerror = (): void => {
      // onclose follows; reconnect is handled there.
    };

    socket.onclose = (): void => {
      this.socket = undefined;
      this.handlers.onClose?.();
      this.scheduleReconnect();
    };
  }

  private scheduleReconnect(): void {
    if (this.stopped) {
      return;
    }
    this.attempt += 1;
    const exponential = BASE_BACKOFF_MS * 2 ** (this.attempt - 1);
    const capped = Math.min(exponential, MAX_BACKOFF_MS);
    const delay = Math.floor(Math.random() * capped);
    this.reconnectTimer = setTimeout(() => this.connect(), delay);
  }
}
