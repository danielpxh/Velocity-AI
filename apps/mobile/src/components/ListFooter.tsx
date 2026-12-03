/**
 * ListFooter — shown at the bottom of the feed list: a spinner while the next
 * page loads, or an "end of feed" note once pagination is exhausted.
 */

import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { colors, fontSize, spacing } from "../theme/index.js";

export interface ListFooterProps {
  readonly loading: boolean;
  readonly exhausted: boolean;
}

export function ListFooter({
  loading,
  exhausted,
}: ListFooterProps): React.JSX.Element | null {
  if (loading) {
    return (
      <View style={styles.footer} accessibilityRole="progressbar">
        <ActivityIndicator color={colors.accent} />
      </View>
    );
  }
  if (exhausted) {
    return (
      <View style={styles.footer}>
        <Text style={styles.note}>You’re all caught up</Text>
      </View>
    );
  }
  return null;
}

const styles = StyleSheet.create({
  footer: {
    paddingVertical: spacing.xl,
    alignItems: "center",
  },
  note: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
});
