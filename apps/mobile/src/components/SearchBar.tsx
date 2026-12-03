/**
 * SearchBar — a non-functional search affordance for Phase 1. It renders an
 * accessible text input styled for the dark theme; wiring to a search endpoint
 * lands in a later phase.
 */

import { useState } from "react";
import { StyleSheet, TextInput, View } from "react-native";
import { colors, fontSize, radius, spacing } from "../theme/index.js";

export interface SearchBarProps {
  readonly placeholder?: string;
}

export function SearchBar({
  placeholder = "Search Velocity",
}: SearchBarProps): React.JSX.Element {
  const [value, setValue] = useState<string>("");

  return (
    <View style={styles.container}>
      <TextInput
        style={styles.input}
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="Search"
        accessibilityRole="search"
        returnKeyType="search"
        autoCorrect={false}
        autoCapitalize="none"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.sm,
  },
  input: {
    backgroundColor: colors.surfaceAlt,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    color: colors.textPrimary,
    fontSize: fontSize.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
});
