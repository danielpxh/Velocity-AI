/**
 * Real-time stream endpoints.
 *
 *   GET /stream/ws  — WebSocket. Upgrades the connection and streams PushEvent
 *                     JSON messages, with periodic pings as heartbeats.
 *   GET /stream/sse — Server-Sent Events. A lightweight one-way fallback for
 *                     clients that cannot hold a socket; streams PushEvent as
 *                     `data:` frames with comment heartbeats.
 *
 * Both register a `PushClient` with the hub on connect and unregister on
 * close/error. Backpressure: each adapter tracks its outbound buffer and drops
 * an event (reporting `false` from `send`) when the client is saturated, rather
 * than buffering without bound.
 */

import { randomUUID } from "node:crypto";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { WebSocket } from "@fastify/websocket";
import type { Hub, PushClient } from "./hub.js";

/** Heartbeat interval. Keeps intermediaries from closing an idle connection. */
const HEARTBEAT_MS = 25_000;

/**
 * Max bytes we let an SSE response buffer before we consider the client slow
 * and start dropping. Node's socket exposes `writableLength`; past this we shed
 * load rather than grow memory.
 */
const SSE_BACKPRESSURE_BYTES = 1_000_000;

/** WebSocket adapter. Drops sends while the socket's buffer is backed up. */
class WsClient implements PushClient {
  readonly id = randomUUID();
  readonly kind = "ws" as const;
  private readonly socket: WebSocket;

  constructor(socket: WebSocket) {
    this.socket = socket;
  }

  send(payload: string): boolean {
    // readyState 1 === OPEN. bufferedAmount rising means the peer is slow.
    if (this.socket.readyState !== 1) {
      return false;
    }
    if (this.socket.bufferedAmount > SSE_BACKPRESSURE_BYTES) {
      return false;
    }
    this.socket.send(payload);
    return true;
  }

  close(): void {
    try {
      this.socket.close();
    } catch {
      // ignore
    }
  }
}

/** SSE adapter. Writes `data:` frames; drops when the socket buffer is full. */
class SseClient implements PushClient {
  readonly id = randomUUID();
  readonly kind = "sse" as const;
  private readonly reply: FastifyReply;

  constructor(reply: FastifyReply) {
    this.reply = reply;
  }

  send(payload: string): boolean {
    const socket = this.reply.raw.socket;
    if (socket !== null && socket.writableLength > SSE_BACKPRESSURE_BYTES) {
      return false;
    }
    // SSE frame: each data line prefixed, terminated by a blank line.
    this.reply.raw.write(`data: ${payload}\n\n`);
    return true;
  }

  writeComment(text: string): void {
    this.reply.raw.write(`: ${text}\n\n`);
  }

  close(): void {
    try {
      this.reply.raw.end();
    } catch {
      // ignore
    }
  }
}

/** Register the WebSocket and SSE endpoints against the shared hub. */
export function registerStreamRoutes(app: FastifyInstance, hub: Hub): void {
  // WebSocket: requires @fastify/websocket to be registered on `app`.
  app.get("/stream/ws", { websocket: true }, (socket: WebSocket) => {
    const client = new WsClient(socket);
    hub.add(client);

    const heartbeat = setInterval(() => {
      if (socket.readyState === 1) {
        socket.ping();
      }
    }, HEARTBEAT_MS);

    const cleanup = (): void => {
      clearInterval(heartbeat);
      hub.remove(client.id);
    };

    socket.on("close", cleanup);
    socket.on("error", cleanup);
  });

  // SSE: a plain GET that holds the response open.
  app.get(
    "/stream/sse",
    (request: FastifyRequest, reply: FastifyReply): void => {
      reply.raw.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      });
      // Open the stream with a comment so proxies flush headers immediately.
      reply.raw.write(": connected\n\n");

      const client = new SseClient(reply);
      hub.add(client);

      const heartbeat = setInterval(() => {
        client.writeComment("ping");
      }, HEARTBEAT_MS);

      const cleanup = (): void => {
        clearInterval(heartbeat);
        hub.remove(client.id);
      };

      request.raw.on("close", cleanup);
      request.raw.on("error", cleanup);
    },
  );
}
