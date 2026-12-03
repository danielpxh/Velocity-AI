/**
 * Small state views for the feed list: loading, error (with retry), and empty.
 * Kept together because they share layout and are only used by FeedScreen.
 */

import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";

export function FeedLoading(): React.JSX.Element {
  return (
    <View style={styles.center} accessibilityRole="progressbar">
      <ActivityIndicator color={colors.accent} />
      <Text style={styles.muted}>Loading your feed…</Text>
    </View>
  );
}

export interface FeedErrorProps {
  readonly message: string;
  readonly onRetry: () => void;
}

export function FeedError({
  message,
  onRetry,
}: FeedErrorProps): React.JSX.Element {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Couldn’t load the feed</Text>
      <Text style={styles.muted}>{message}</Text>
      <TouchableOpacity
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Retry loading the feed"
        style={styles.button}
      >
        <Text style={styles.buttonLabel}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

export function FeedEmpty(): React.JSX.Element {
  return (
    <View style={styles.center}>
      <Text style={styles.title}>Nothing here yet</Text>
      <Text style={styles.muted}>New stories will appear as they land.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.xxl,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
  },
  muted: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  button: {
    marginTop: spacing.sm,
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    minHeight: 44,
    justifyContent: "center",
  },
  buttonLabel: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
});
