/**
 * Text normalisation and whole-word phrase matching for the classifier.
 *
 * Kept deliberately small and dependency-free so it stays pure and fast.
 * Matching is whole-word (token-boundary) rather than raw substring, so
 * "ai" does not match "said" and "eth" does not match "ethics".
 */

/**
 * Lowercase and collapse the text to single-spaced alphanumeric tokens.
 * Punctuation becomes whitespace; multiple spaces collapse to one. The
 * leading and trailing single space lets callers test phrases with
 * ` phrase ` boundaries cheaply.
 *
 * Note: `&` is preserved so finance tickers like "s&p 500" survive.
 */
export function normaliseText(input: string): string {
  const lowered = input.toLowerCase();
  const collapsed = lowered.replace(/[^a-z0-9&]+/g, " ").replace(/\s+/g, " ").trim();
  return ` ${collapsed} `;
}

/**
 * Does the normalised haystack contain `phrase` as a whole token or token
 * sequence? `phrase` is normalised the same way before comparison, so callers
 * can pass human-readable phrases ("interest rate", "s&p 500").
 */
export function containsPhrase(normalisedHaystack: string, phrase: string): boolean {
  const needle = normaliseText(phrase).trim();
  if (needle.length === 0) {
    return false;
  }
  return normalisedHaystack.includes(` ${needle} `);
}
