/**
 * MarketRow — a single row in a Markets section list: the instrument symbol on
 * the left, the formatted price and signed percent change on the right. The
 * change is coloured green for a gain, red for a loss, muted when flat, reusing
 * the shared `colors.positive` / `colors.negative` tokens.
 */

import { StyleSheet, Text, View } from "react-native";
import type { MarketTick } from "@velocity/schema";
import { colors, fontSize, fontWeight, spacing } from "../theme/index.js";

export interface MarketRowProps {
  readonly tick: MarketTick;
}

function formatPrice(price: number): string {
  return price.toLocaleString(undefined, {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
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

export function MarketRow({ tick }: MarketRowProps): React.JSX.Element {
  const color = changeColor(tick.changePct);
  return (
    <View
      style={styles.row}
      accessibilityRole="text"
      accessibilityLabel={`${tick.symbol}, ${formatPrice(
        tick.price,
      )}, ${formatChange(tick.changePct)}`}
    >
      <Text style={styles.symbol} numberOfLines={1}>
        {tick.symbol}
      </Text>
      <View style={styles.values}>
        <Text style={styles.price}>{formatPrice(tick.price)}</Text>
        <Text style={[styles.change, { color }]}>
          {formatChange(tick.changePct)}
        </Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 44,
    gap: spacing.md,
  },
  symbol: {
    color: colors.textPrimary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    flexShrink: 1,
  },
  values: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  price: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    minWidth: 80,
    textAlign: "right",
  },
  change: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
    minWidth: 64,
    textAlign: "right",
  },
});
