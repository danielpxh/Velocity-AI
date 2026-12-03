/**
 * Connection hub.
 *
 * Tracks every connected real-time client (WebSocket or SSE) and broadcasts a
 * serialised `PushEvent` to all of them. Transport details live behind the
 * `PushClient` interface so the hub does not care whether a client is a socket
 * or an event-stream.
 *
 * Backpressure: each client reports whether it is falling behind (a bounded
 * outbound buffer). When a client is saturated we drop the event for that
 * client rather than buffer without limit — a slow consumer must never grow the
 * gateway's memory unbounded. Dropped-event counts are tracked for observability.
 */

import type { PushEvent } from "@velocity/schema";
import { serialisePushEvent } from "./push.js";

/**
 * A connected client the hub can push to. Implemented by the WS and SSE
 * adapters. `send` returns false when the client is saturated and the event was
 * dropped (backpressure), true when accepted.
 */
export interface PushClient {
  readonly id: string;
  readonly kind: "ws" | "sse";
  /** Send a pre-serialised payload. Returns false if dropped (backpressure). */
  send(payload: string): boolean;
  /** Close the underlying transport. */
  close(): void;
}

export interface HubStats {
  readonly clients: number;
  readonly ws: number;
  readonly sse: number;
  readonly delivered: number;
  readonly dropped: number;
}

/** Minimal logger surface, satisfied by Fastify's logger. */
export interface Logger {
  info(obj: unknown, msg?: string): void;
  warn(obj: unknown, msg?: string): void;
}

export class Hub {
  private readonly clients = new Map<string, PushClient>();
  private readonly log: Logger;
  private delivered = 0;
  private dropped = 0;

  constructor(log: Logger) {
    this.log = log;
  }

  /** Register a client. It will receive every subsequent broadcast. */
  add(client: PushClient): void {
    this.clients.set(client.id, client);
    this.log.info(
      { clientId: client.id, kind: client.kind, total: this.clients.size },
      "push client connected",
    );
  }

  /** Unregister a client (on close/error). Idempotent. */
  remove(clientId: string): void {
    if (this.clients.delete(clientId)) {
      this.log.info(
        { clientId, total: this.clients.size },
        "push client disconnected",
      );
    }
  }

  /** Broadcast one event to every connected client. */
  broadcast(event: PushEvent): void {
    if (this.clients.size === 0) {
      return;
    }
    const payload = serialisePushEvent(event);
    for (const client of this.clients.values()) {
      const accepted = client.send(payload);
      if (accepted) {
        this.delivered += 1;
      } else {
        this.dropped += 1;
        this.log.warn(
          { clientId: client.id, kind: client.kind },
          "push dropped for saturated client (backpressure)",
        );
      }
    }
  }

  stats(): HubStats {
    let ws = 0;
    let sse = 0;
    for (const client of this.clients.values()) {
      if (client.kind === "ws") {
        ws += 1;
      } else {
        sse += 1;
      }
    }
    return {
      clients: this.clients.size,
      ws,
      sse,
      delivered: this.delivered,
      dropped: this.dropped,
    };
  }

  /** Close and drop every client. Called on graceful shutdown. */
  closeAll(): void {
    for (const client of this.clients.values()) {
      try {
        client.close();
      } catch {
        // Best-effort: a failing close must not block shutdown of the rest.
      }
    }
    this.clients.clear();
  }
}
