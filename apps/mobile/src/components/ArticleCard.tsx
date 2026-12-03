/**
 * ArticleCard — renders a `NewsItem` of kind "article" (and is also the
 * fallback for "market" items in Phase 1). Shows the lead image, headline,
 * one-line summary, and a footer with source name, relative time, and the
 * sector tag.
 */

import { Image, StyleSheet, Text, View } from "react-native";
import type { NewsItem } from "@velocity/schema";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";
import { relativeTime } from "../lib/relativeTime.js";
import { SectorTag } from "./SectorTag.js";

export interface ArticleCardProps {
  readonly item: NewsItem;
}

export function ArticleCard({ item }: ArticleCardProps): React.JSX.Element {
  const when = relativeTime(item.timestamp);

  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel={`${item.title}. ${item.source.name}${
        when !== "" ? `, ${when}` : ""
      }`}
    >
      {item.imageUrl !== undefined ? (
        <Image
          source={{ uri: item.imageUrl }}
          style={styles.image}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          accessible={false}
        />
      ) : null}

      <View style={styles.body}>
        <Text style={styles.title} numberOfLines={3}>
          {item.title}
        </Text>
        {item.summary !== "" ? (
          <Text style={styles.summary} numberOfLines={2}>
            {item.summary}
          </Text>
        ) : null}

        <View style={styles.footer}>
          <Text style={styles.source} numberOfLines={1}>
            {item.source.name}
          </Text>
          {when !== "" ? (
            <>
              <Text style={styles.dot}>·</Text>
              <Text style={styles.time}>{when}</Text>
            </>
          ) : null}
          <View style={styles.spacer} />
          <SectorTag sector={item.sector} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: "hidden",
  },
  image: {
    width: "100%",
    height: 180,
    backgroundColor: colors.surfaceAlt,
  },
  body: {
    padding: spacing.lg,
    gap: spacing.sm,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    lineHeight: fontSize.lg * 1.3,
  },
  summary: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    lineHeight: fontSize.sm * 1.4,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  source: {
    color: colors.textPrimary,
    fontSize: fontSize.xs,
    fontWeight: fontWeight.medium,
    flexShrink: 1,
  },
  dot: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  time: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  spacer: {
    flex: 1,
  },
});
