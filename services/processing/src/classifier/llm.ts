/**
 * LLM escalation hook for the classifier.
 *
 * PHASE 2: NOT WIRED. The deterministic classifier is the authoritative path
 * today. This interface exists so a later phase can enable a model-backed
 * fallback for genuinely ambiguous items without changing any caller: inject
 * an implementation of `LlmClassifier` and the classifier will consult it only
 * when the cheap deterministic signals are inconclusive.
 *
 * Any real implementation MUST live behind this interface (I/O at the edge),
 * set its own timeout and bounded retries, and degrade to the deterministic
 * result on failure — never block the pipeline on an AI outage. No
 * implementation is provided here precisely so Phase 2 carries no API
 * dependency, key, or network cost.
 */

import type { Sector } from "@velocity/schema";

/** Minimal fields an LLM classifier may use. Mirrors the deterministic input. */
export interface LlmClassifierInput {
  readonly title: string;
  readonly summary?: string;
  readonly body?: string;
  readonly sourceName?: string;
  readonly tags?: readonly string[];
}

export interface LlmClassifierResult {
  readonly sector: Sector;
  /** Model-reported confidence, normalised 0–1. */
  readonly confidence: number;
}

/**
 * Injectable async classifier. Implementations must be side-effect-safe to
 * call and must not throw for transport errors — resolve with a low-confidence
 * result or let the caller's guard treat a rejection as "no opinion".
 */
export interface LlmClassifier {
  classify(input: LlmClassifierInput): Promise<LlmClassifierResult>;
}
