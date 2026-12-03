/**
 * SectorTag — a small pill showing an item's sector (e.g. "Tech").
 */

import { StyleSheet, Text, View } from "react-native";
import type { Sector } from "@velocity/schema";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";

const LABELS: Record<Sector, string> = {
  finance: "Finance",
  tech: "Tech",
  gaming: "Gaming",
  sports: "Sports",
  world: "World",
  crypto: "Crypto",
};

export interface SectorTagProps {
  readonly sector: Sector;
}

export function SectorTag({ sector }: SectorTagProps): React.JSX.Element {
  return (
    <View style={styles.tag}>
      <Text style={styles.label}>{LABELS[sector]}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.surfaceAlt,
  },
  label: {
    color: colors.accent,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.semibold,
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
});
