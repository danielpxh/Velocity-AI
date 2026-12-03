/**
 * FeedHeader — the "Briefed" title row with the live indicator.
 */

import { StyleSheet, Text, View } from "react-native";
import { colors, fontSize, fontWeight, spacing } from "../theme/index.js";
import { LiveBadge } from "./LiveBadge.js";

export interface FeedHeaderProps {
  /** Whether the live push stream is connected. Drives the badge state. */
  readonly live?: boolean;
}

export function FeedHeader({ live = true }: FeedHeaderProps): React.JSX.Element {
  return (
    <View style={styles.row}>
      <Text
        style={styles.title}
        accessibilityRole="header"
        accessibilityLabel="Briefed"
      >
        Briefed
      </Text>
      <LiveBadge connected={live} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    letterSpacing: -0.5,
  },
});
