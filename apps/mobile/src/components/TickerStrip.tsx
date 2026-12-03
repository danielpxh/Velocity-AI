/**
 * TickerStrip — a horizontal strip of market ticks above the feed. Green for a
 * positive `changePct`, red for negative. The ticker is empty in Phase 1 (the
 * market connector lands in Phase 3), so the strip renders a quiet placeholder
 * when there is nothing to show rather than disappearing.
 */

import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { MarketTick } from "@velocity/schema";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";

export interface TickerStripProps {
  readonly ticks: readonly MarketTick[];
}

function formatChange(changePct: number): string {
  const sign = changePct > 0 ? "+" : "";
  return `${sign}${changePct.toFixed(2)}%`;
}

function changeColor(changePct: number): string {
  if (changePct > 0) {
    return colors.positive;
  }
  if (changePct < 0) {
    return colors.negative;
  }
  return colors.textSecondary;
}

function TickItem({ tick }: { tick: MarketTick }): React.JSX.Element {
  const color = changeColor(tick.changePct);
  return (
    <View
      style={styles.tick}
      accessibilityRole="text"
      accessibilityLabel={`${tick.symbol} ${tick.price}, ${formatChange(
        tick.changePct,
      )}`}
    >
      <Text style={styles.symbol}>{tick.symbol}</Text>
      <Text style={styles.price}>{tick.price.toLocaleString()}</Text>
      <Text style={[styles.change, { color }]}>
        {formatChange(tick.changePct)}
      </Text>
    </View>
  );
}

export function TickerStrip({ ticks }: TickerStripProps): React.JSX.Element {
  if (ticks.length === 0) {
    return (
      <View style={styles.container}>
        <Text style={styles.placeholder} accessibilityRole="text">
          Markets open soon
        </Text>
      </View>
    );
  }

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={styles.container}
      accessibilityLabel="Market ticker"
    >
      {ticks.map((tick) => (
        <TickItem key={tick.symbol} tick={tick} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    minHeight: 40,
  },
  row: {
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
  },
  tick: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    paddingVertical: spacing.sm,
  },
  symbol: {
    color: colors.textPrimary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  price: {
    color: colors.textSecondary,
    fontSize: fontSize.xs,
  },
  change: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
  },
  placeholder: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
});
