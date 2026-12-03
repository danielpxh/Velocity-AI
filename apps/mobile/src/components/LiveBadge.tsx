/**
 * LiveBadge — a small pulsing dot + "LIVE" label shown in the header to
 * signal that the feed updates in real time.
 */

import { StyleSheet, Text, View } from "react-native";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";

export function LiveBadge(): React.JSX.Element {
  return (
    <View
      style={styles.container}
      accessibilityRole="text"
      accessibilityLabel="Live feed"
    >
      <View style={styles.dot} accessibilityElementsHidden />
      <Text style={styles.label}>LIVE</Text>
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
