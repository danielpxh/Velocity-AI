/**
 * Phase 7 personalisation write handlers: read tracking, interest learning,
 * and device-token registration.
 *
 * These are the only user-originated writes in the gateway. Each validates its
 * input at the trust boundary and delegates learning to the processing ranker
 * (`applyRead`/`emptyProfile`) so the affinity maths lives in one place.
 */

import type { Sector } from "@velocity/schema";
import { applyRead, emptyProfile, type ReadEvent } from "@velocity/processing";
import type { Database } from "./db.js";
import { rowToProfileModel } from "./profileMap.js";

/** Thrown on invalid client input; maps to HTTP 400. */
export class BadInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "BadInputError";
  }
}

/** Thrown when a referenced resource does not exist; maps to HTTP 404. */
export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NotFoundError";
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_USER_ID_LENGTH = 128;
const VALID_PLATFORMS = ["apns", "fcm", "webpush"] as const;

function requireString(value: unknown, field: string, maxLength: number): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new BadInputError(`${field} is required`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw new BadInputError(`${field} exceeds ${maxLength} characters`);
  }
  return trimmed;
}

export interface RecordReadInput {
  readonly userId: unknown;
  readonly itemId: unknown;
}

/**
 * Record that a user read an item, then fold that signal into their interest
 * profile. Returns the updated per-sector weights. Idempotent-ish: each read
 * is appended and nudges the profile; re-reading the same item re-reinforces
 * its sector (which is the intended behaviour).
 */
export async function recordReadAndLearn(
  db: Database,
  input: RecordReadInput,
): Promise<{ sector: Sector; weights: Record<Sector, number> }> {
  const userId = requireString(input.userId, "userId", MAX_USER_ID_LENGTH);
  const itemId = requireString(input.itemId, "itemId", 64);
  if (!UUID_RE.test(itemId)) {
    throw new BadInputError("itemId must be a UUID");
  }

  const sector = await db.recordRead(userId, itemId);
  if (sector === undefined) {
    throw new NotFoundError(`Unknown item: ${itemId}`);
  }

  const existingRow = await db.fetchInterestProfile(userId);
  const current =
    existingRow !== undefined
      ? rowToProfileModel(existingRow)
      : emptyProfile(userId);

  const event: ReadEvent = {
    userId,
    itemId,
    sector,
    readAt: new Date().toISOString(),
  };
  const updated = applyRead(current, event);

  await db.upsertInterestProfile({
    userId: updated.userId,
    weights: updated.weights,
    followedHandles: updated.followedHandles,
    mutedSources: updated.mutedSources,
    updatedAt: updated.updatedAt,
  });

  return { sector, weights: updated.weights };
}

export interface RegisterDeviceInput {
  readonly userId: unknown;
  readonly token: unknown;
  readonly platform: unknown;
}

/** Register a device push token for a user (Phase 7 notifications). */
export async function registerDevice(
  db: Database,
  input: RegisterDeviceInput,
): Promise<void> {
  const userId = requireString(input.userId, "userId", MAX_USER_ID_LENGTH);
  const token = requireString(input.token, "token", 4096);
  const platformRaw = requireString(input.platform, "platform", 16);
  if (!(VALID_PLATFORMS as readonly string[]).includes(platformRaw)) {
    throw new BadInputError(
      `platform must be one of: ${VALID_PLATFORMS.join(", ")}`,
    );
  }
  await db.registerDeviceToken(
    token,
    userId,
    platformRaw as (typeof VALID_PLATFORMS)[number],
  );
}
