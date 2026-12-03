/**
 * LiveBadge — a small dot + status label in the header signalling the
 * real-time connection. When `connected` is false it dims to a muted
 * "RECONNECTING" state so the user knows pushes are paused.
 */

import { StyleSheet, Text, View } from "react-native";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";

export interface LiveBadgeProps {
  /** Whether the live push stream is currently connected. Defaults to true. */
  readonly connected?: boolean;
}

export function LiveBadge({
  connected = true,
}: LiveBadgeProps): React.JSX.Element {
  const label = connected ? "LIVE" : "RECONNECTING";
  const tint = connected ? colors.live : colors.textMuted;
  return (
    <View
      style={styles.container}
      accessibilityRole="text"
      accessibilityLabel={connected ? "Live feed" : "Reconnecting to live feed"}
    >
      <View
        style={[styles.dot, { backgroundColor: tint }]}
        accessibilityElementsHidden
      />
      <Text style={[styles.label, { color: tint }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.live,
  },
  label: {
    color: colors.live,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
    letterSpacing: 0.5,
  },
});
