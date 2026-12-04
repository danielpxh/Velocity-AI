/**
 * Push notifications — Phase 7.
 *
 * Delivers out-of-app alerts (APNs / FCM / web push) for high-signal items.
 * The sender is abstracted behind `PushNotifier` so platform transports can be
 * added without touching callers. A `NoopNotifier` is used when no provider is
 * configured, so the gateway runs end-to-end with notifications disabled.
 *
 * `FcmNotifier` is a concrete transport using FCM's HTTP API via `fetch`
 * (dependency-free, bounded by a timeout). APNs and web push follow the same
 * interface when their credentials are wired; they are intentionally left as
 * no-ops here so Phase 7 ships without hard provider dependencies.
 */

import type { NewsItem } from "@velocity/schema";
import { optionalEnv } from "@velocity/processing";

/** A device registration the notifier can target. */
export interface Device {
  readonly token: string;
  readonly platform: "apns" | "fcm" | "webpush";
}

/** The alert payload derived from an item. */
export interface Notification {
  readonly title: string;
  readonly body: string;
  /** Deep-link / item id so the client can open the right card. */
  readonly itemId: string;
}

export interface PushNotifier {
  /** Send one notification to a set of devices. Must never throw. */
  send(devices: readonly Device[], notification: Notification): Promise<void>;
}

/** Build the alert payload shown to the user from an item. */
export function toNotification(item: NewsItem): Notification {
  const body = item.summary.trim().length > 0 ? item.summary : item.title;
  return { title: item.source.name, body, itemId: item.id };
}

/** No-op notifier used when no push provider is configured. */
export class NoopNotifier implements PushNotifier {
  async send(): Promise<void> {
    /* notifications disabled */
  }
}

const FCM_SEND_URL = "https://fcm.googleapis.com/fcm/send";
const FCM_TIMEOUT_MS = 8_000;

/**
 * FCM transport. Sends to the subset of devices on the `fcm` platform. Best
 * effort: a transport failure is swallowed so a push outage never affects the
 * request that triggered it.
 */
export class FcmNotifier implements PushNotifier {
  constructor(
    private readonly serverKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly log: (msg: string, meta?: Record<string, unknown>) => void = () =>
      undefined,
  ) {}

  async send(
    devices: readonly Device[],
    notification: Notification,
  ): Promise<void> {
    const tokens = devices
      .filter((d) => d.platform === "fcm")
      .map((d) => d.token);
    if (tokens.length === 0) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FCM_TIMEOUT_MS);
    try {
      const response = await this.fetchImpl(FCM_SEND_URL, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "content-type": "application/json",
          authorization: `key=${this.serverKey}`,
        },
        body: JSON.stringify({
          registration_ids: tokens,
          notification: {
            title: notification.title,
            body: notification.body,
          },
          data: { itemId: notification.itemId },
        }),
      });
      if (!response.ok) {
        this.log("fcm send non-2xx (dropped)", { status: response.status });
      }
    } catch (error) {
      this.log("fcm send failed (dropped)", {
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      clearTimeout(timer);
    }
  }
}

/**
 * Build the notifier from the environment. Returns a no-op notifier when no
 * provider is configured so the gateway runs with notifications disabled.
 */
export function createNotifier(
  log: (msg: string, meta?: Record<string, unknown>) => void = () => undefined,
): PushNotifier {
  const fcmKey = optionalEnv("FCM_SERVER_KEY");
  if (fcmKey !== undefined) {
    log("fcm notifier enabled");
    return new FcmNotifier(fcmKey, fetch, log);
  }
  log("no push provider configured — notifications disabled (no-op)");
  return new NoopNotifier();
}
