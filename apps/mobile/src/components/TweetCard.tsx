/**
 * TweetCard — renders a `NewsItem` of kind "tweet". Visually distinct from an
 * article: an accent left-border, avatar + display name + @handle header, and
 * the tweet text (`title`) as the body. Falls back gracefully when the avatar
 * or handle is missing.
 */

import { Image, StyleSheet, Text, View } from "react-native";
import type { NewsItem } from "@velocity/schema";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";
import { relativeTime } from "../lib/relativeTime.js";

export interface TweetCardProps {
  readonly item: NewsItem;
}

function initials(name: string): string {
  const trimmed = name.replace(/^@/, "").trim();
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : "?";
}

export function TweetCard({ item }: TweetCardProps): React.JSX.Element {
  const when = relativeTime(item.timestamp);
  const handle = item.source.handle;
  const avatarUrl = item.source.avatarUrl;

  return (
    <View
      style={styles.card}
      accessibilityRole="summary"
      accessibilityLabel={`Tweet from ${item.source.name}${
        handle !== undefined ? ` ${handle}` : ""
      }. ${item.title}`}
    >
      <View style={styles.header}>
        {avatarUrl !== undefined ? (
          <Image
            source={{ uri: avatarUrl }}
            style={styles.avatar}
            resizeMode="cover"
            accessible={false}
          />
        ) : (
          <View style={styles.avatarFallback}>
            <Text style={styles.avatarInitials}>
              {initials(item.source.name)}
            </Text>
          </View>
        )}

        <View style={styles.identity}>
          <Text style={styles.name} numberOfLines={1}>
            {item.source.name}
          </Text>
          {handle !== undefined ? (
            <Text style={styles.handle} numberOfLines={1}>
              {handle}
            </Text>
          ) : null}
        </View>

        {when !== "" ? <Text style={styles.time}>{when}</Text> : null}
      </View>

      <Text style={styles.text}>{item.title}</Text>
    </View>
  );
}

const AVATAR = 40;

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderLeftWidth: 3,
    borderLeftColor: colors.accent,
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  avatar: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
  },
  avatarFallback: {
    width: AVATAR,
    height: AVATAR,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarInitials: {
    color: colors.textPrimary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  identity: {
    flex: 1,
  },
  name: {
    color: colors.textPrimary,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  handle: {
    color: colors.textMuted,
    fontSize: fontSize.sm,
  },
  time: {
    color: colors.textMuted,
    fontSize: fontSize.xs,
  },
  text: {
    color: colors.textPrimary,
    fontSize: fontSize.md,
    lineHeight: fontSize.md * 1.45,
  },
});
