/**
 * Dark-theme design tokens for the Velocity mobile client.
 *
 * A single source of truth for colour, spacing, radius, and type so every
 * component stays visually consistent. Mobile-first and dark by default.
 */

export const colors = {
  /** App background (near-black). */
  background: "#0B0E13",
  /** Raised surfaces: cards, bars. */
  surface: "#141922",
  /** Slightly lighter surface for inputs/chips. */
  surfaceAlt: "#1C2330",
  /** Hairline borders. */
  border: "#242C3A",

  textPrimary: "#F2F5FA",
  textSecondary: "#9BA6B7",
  textMuted: "#6B7688",

  /** Brand accent. */
  accent: "#4C8DFF",
  /** Live indicator / positive affordances. */
  live: "#FF4D5E",

  /** Ticker up / down. */
  positive: "#2ECC71",
  negative: "#FF5A5F",

  /** On-accent text. */
  onAccent: "#FFFFFF",
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  pill: 999,
} as const;

export const fontSize = {
  xs: 11,
  sm: 13,
  md: 15,
  lg: 18,
  xl: 22,
  xxl: 28,
} as const;

export const fontWeight = {
  regular: "400",
  medium: "500",
  semibold: "600",
  bold: "700",
} as const;

export type Colors = typeof colors;
export type Spacing = typeof spacing;
