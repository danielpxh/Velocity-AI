/** Public API of the classifier stage. */

export { classify } from "./classify.js";
export type {
  ClassifierInput,
  ClassificationResult,
  ClassificationReason,
} from "./classify.js";

export { applyClassification } from "./apply.js";
export type {
  ApplyClassificationOptions,
  ClassifiedNewsItem,
} from "./apply.js";

export type {
  LlmClassifier,
  LlmClassifierInput,
  LlmClassifierResult,
} from "./llm.js";

export {
  classifyWithEscalation,
  MIN_LLM_OVERRIDE_CONFIDENCE,
  type EscalatingClassifierOptions,
} from "./escalate.js";

export { DEFAULT_SECTOR, MIN_CONFIDENT_SCORE } from "./config.js";
