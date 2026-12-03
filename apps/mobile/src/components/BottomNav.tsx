/**
 * BottomNav — the five-tab bottom navigation: Feed, Markets, Saved, Alerts,
 * Settings. Phase 1 ships the Feed tab; the rest are stubs. Purely
 * presentational — the active tab and change handler are owned by the screen.
 */

import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { colors, fontSize, fontWeight, spacing } from "../theme/index.js";

export type NavTab = "feed" | "markets" | "saved" | "alerts" | "settings";

interface NavEntry {
  readonly key: NavTab;
  readonly label: string;
  /** Simple glyph stand-in; replaced with an icon set in a later phase. */
  readonly glyph: string;
}

const ENTRIES: readonly NavEntry[] = [
  { key: "feed", label: "Feed", glyph: "≋" },
  { key: "markets", label: "Markets", glyph: "📈" },
  { key: "saved", label: "Saved", glyph: "☆" },
  { key: "alerts", label: "Alerts", glyph: "◔" },
  { key: "settings", label: "Settings", glyph: "⚙" },
];

export interface BottomNavProps {
  readonly active: NavTab;
  readonly onChange: (tab: NavTab) => void;
}

export function BottomNav({
  active,
  onChange,
}: BottomNavProps): React.JSX.Element {
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {ENTRIES.map((entry) => {
        const selected = entry.key === active;
        const tint = selected ? colors.accent : colors.textMuted;
        return (
          <TouchableOpacity
            key={entry.key}
            onPress={() => onChange(entry.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={entry.label}
            style={styles.item}
          >
            <Text style={[styles.glyph, { color: tint }]}>{entry.glyph}</Text>
            <Text style={[styles.label, { color: tint }]}>{entry.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: "row",
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    paddingTop: spacing.sm,
    paddingBottom: spacing.lg,
  },
  item: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    minHeight: 44,
  },
  glyph: {
    fontSize: fontSize.lg,
  },
  label: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
  },
});
