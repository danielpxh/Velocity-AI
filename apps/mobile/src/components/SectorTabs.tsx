/**
 * SectorTabs — horizontal, scrollable filter tabs. "For you" (the personalised
 * feed, `null`) plus a tab per sector. The active tab drives the feed hook's
 * filter. Phase 1 surfaces Finance, Tech, and Gaming per the roadmap; the full
 * `SECTORS` set is available for later phases.
 */

import { ScrollView, StyleSheet, Text, TouchableOpacity } from "react-native";
import type { Sector } from "@velocity/schema";
import type { FeedFilter } from "../hooks/useFeed.js";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";

export interface SectorTab {
  readonly key: string;
  readonly label: string;
  readonly value: FeedFilter;
}

/** Phase 1 tab set. Add more `Sector`s here as phases land. */
export const FEED_TABS: readonly SectorTab[] = [
  { key: "for-you", label: "For you", value: null },
  { key: "finance", label: "Finance", value: "finance" satisfies Sector },
  { key: "tech", label: "Tech", value: "tech" satisfies Sector },
  { key: "gaming", label: "Gaming", value: "gaming" satisfies Sector },
];

export interface SectorTabsProps {
  readonly active: FeedFilter;
  readonly onChange: (value: FeedFilter) => void;
  readonly tabs?: readonly SectorTab[];
}

export function SectorTabs({
  active,
  onChange,
  tabs = FEED_TABS,
}: SectorTabsProps): React.JSX.Element {
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
    >
      {tabs.map((tab) => {
        const selected = tab.value === active;
        return (
          <TouchableOpacity
            key={tab.key}
            onPress={() => onChange(tab.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={tab.label}
            style={[styles.tab, selected ? styles.tabActive : null]}
          >
            <Text style={[styles.label, selected ? styles.labelActive : null]}>
              {tab.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.sm,
  },
  tab: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  tabActive: {
    backgroundColor: colors.accent,
    borderColor: colors.accent,
  },
  label: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  labelActive: {
    color: colors.onAccent,
    fontWeight: fontWeight.semibold,
  },
});
