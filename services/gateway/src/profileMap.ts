/**
 * Map an `interest_profile` row to the shared {@link InterestProfile} model.
 *
 * The DB stores `weights` as a partial jsonb map; this fills every sector with
 * a neutral default so the ranker always sees a complete profile. Shared by the
 * personalised feed and the read-tracking handler so the normalisation lives in
 * one place.
 */

import type { InterestProfile, Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";
import type { InterestProfileRow } from "./db.js";

/** Neutral affinity used for sectors absent from the stored weights map. */
const NEUTRAL = 0.5;

export function rowToProfileModel(row: InterestProfileRow): InterestProfile {
  const weights = {} as Record<Sector, number>;
  for (const sector of SECTORS) {
    const value = row.weights[sector];
    weights[sector] =
      typeof value === "number" && Number.isFinite(value) ? value : NEUTRAL;
  }
  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : new Date(row.updated_at).toISOString();
  return {
    userId: row.user_id,
    weights,
    followedHandles: row.followed_handles ?? [],
    mutedSources: row.muted_sources ?? [],
    updatedAt,
  };
}
