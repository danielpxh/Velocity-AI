/**
 * Interest-profile learning — Phase 7.
 *
 * Turns a user's reading history into the per-sector affinity weights the
 * ranker consumes. Each read nudges the read item's sector up via an
 * exponential moving average, and all sectors decay gently toward neutral over
 * time so stale interests fade. Pure and deterministic: given the current
 * profile and a read event it returns a new profile.
 */

import type { InterestProfile, Sector } from "@velocity/schema";
import { SECTORS } from "@velocity/schema";

/** A single "user read this item" signal. */
export interface ReadEvent {
  readonly userId: string;
  readonly itemId: string;
  readonly sector: Sector;
  /** Optional tweet handle so follows can be inferred. */
  readonly sourceHandle?: string;
  /** ISO 8601 time of the read. */
  readonly readAt: string;
}

/** Neutral starting affinity for every sector. */
const NEUTRAL = 0.5;
/** How strongly a single read pulls its sector toward 1. */
const LEARNING_RATE = 0.15;
/** How strongly non-read sectors drift back toward neutral per read. */
const DECAY_RATE = 0.01;

function neutralWeights(): Record<Sector, number> {
  const weights = {} as Record<Sector, number>;
  for (const sector of SECTORS) {
    weights[sector] = NEUTRAL;
  }
  return weights;
}

/** A fresh, neutral profile for a user with no history. */
export function emptyProfile(userId: string, now = new Date()): InterestProfile {
  return {
    userId,
    weights: neutralWeights(),
    followedHandles: [],
    mutedSources: [],
    updatedAt: now.toISOString(),
  };
}

function clamp01(value: number): number {
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Apply one read event to a profile, returning a new profile. The read
 * sector's weight moves toward 1 by `LEARNING_RATE`; every other sector drifts
 * toward neutral by `DECAY_RATE`.
 */
export function applyRead(
  profile: InterestProfile,
  event: ReadEvent,
): InterestProfile {
  const weights = {} as Record<Sector, number>;
  for (const sector of SECTORS) {
    const current = profile.weights[sector] ?? NEUTRAL;
    if (sector === event.sector) {
      weights[sector] = clamp01(current + (1 - current) * LEARNING_RATE);
    } else {
      // Drift toward neutral, not toward zero, so untouched interests persist.
      weights[sector] = clamp01(current + (NEUTRAL - current) * DECAY_RATE);
    }
  }

  const followedHandles =
    event.sourceHandle !== undefined &&
    !profile.followedHandles.includes(event.sourceHandle)
      ? [...profile.followedHandles, event.sourceHandle]
      : profile.followedHandles;

  return {
    userId: profile.userId,
    weights,
    followedHandles,
    mutedSources: profile.mutedSources,
    updatedAt: event.readAt,
  };
}

/** Fold a batch of reads into a profile in chronological order. */
export function applyReads(
  profile: InterestProfile,
  events: readonly ReadEvent[],
): InterestProfile {
  return [...events]
    .sort((a, b) => a.readAt.localeCompare(b.readAt))
    .reduce(applyRead, profile);
}
