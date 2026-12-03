/**
 * PlaceholderScreen — a simple stub for bottom-nav destinations that aren't
 * built yet (Saved, Alerts, Settings). Keeps the shell switch total so every
 * tab renders something, dark-themed and accessible.
 */

import { StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native";
import { colors, fontSize, fontWeight, spacing } from "../theme/index.js";

export interface PlaceholderScreenProps {
  readonly title: string;
}

export function PlaceholderScreen({
  title,
}: PlaceholderScreenProps): React.JSX.Element {
  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.center}>
        <Text
          style={styles.title}
          accessibilityRole="header"
          accessibilityLabel={title}
        >
          {title}
        </Text>
        <Text style={styles.note}>Coming in a later phase.</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.xl,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  },
  note: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
  },
});
