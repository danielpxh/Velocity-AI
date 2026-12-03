/**
 * MarketsScreen — the Markets tab.
 *
 * Header ("Markets" + live badge), sub-tabs (Overview / Crypto / Forex /
 * Commodities), and, on Overview, a "US Indices" section driven by the latest
 * market ticks plus a "Finance News" list that reuses the feed API filtered to
 * the finance sector. Crypto / Forex / Commodities are lightweight
 * "coming soon" placeholders in Phase 3.
 *
 * Tick data is owned by `useMarkets`; the finance news list by `useFeed`. This
 * screen only composes the pieces and handles their loading / error / empty
 * states.
 */

import { useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native";
import type { MarketTick, NewsItem } from "@velocity/schema";
import { colors, fontSize, fontWeight, radius, spacing } from "../theme/index.js";
import { useMarkets } from "../hooks/useMarkets.js";
import { useFeed } from "../hooks/useFeed.js";
import { LiveBadge } from "../components/LiveBadge.js";
import { MarketRow } from "../components/MarketRow.js";
import { FeedCard } from "../components/FeedCard.js";

type MarketTab = "overview" | "crypto" | "forex" | "commodities";

interface MarketTabEntry {
  readonly key: MarketTab;
  readonly label: string;
}

const MARKET_TABS: readonly MarketTabEntry[] = [
  { key: "overview", label: "Overview" },
  { key: "crypto", label: "Crypto" },
  { key: "forex", label: "Forex" },
  { key: "commodities", label: "Commodities" },
];

/** Symbols that make up the "US Indices" section, in display order. */
const US_INDEX_SYMBOLS: readonly string[] = ["S&P 500", "NASDAQ", "DOW"];

function pickIndices(ticks: readonly MarketTick[]): MarketTick[] {
  const bySymbol = new Map(ticks.map((tick) => [tick.symbol, tick]));
  return US_INDEX_SYMBOLS.flatMap((symbol) => {
    const tick = bySymbol.get(symbol);
    return tick !== undefined ? [tick] : [];
  });
}

export function MarketsScreen(): React.JSX.Element {
  const [tab, setTab] = useState<MarketTab>("overview");
  const markets = useMarkets();
  const financeFeed = useFeed("finance");

  const indices = useMemo(() => pickIndices(markets.ticks), [markets.ticks]);

  const refreshing = markets.isRefreshing || financeFeed.isRefreshing;
  const onRefresh = (): void => {
    markets.refresh();
    financeFeed.refresh();
  };

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <View style={styles.header}>
          <Text
            style={styles.title}
            accessibilityRole="header"
            accessibilityLabel="Markets"
          >
            Markets
          </Text>
          <LiveBadge />
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsRow}
          accessibilityRole="tablist"
        >
          {MARKET_TABS.map((entry) => {
            const selected = entry.key === tab;
            return (
              <TouchableOpacity
                key={entry.key}
                onPress={() => setTab(entry.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected }}
                accessibilityLabel={entry.label}
                style={[styles.tab, selected ? styles.tabActive : null]}
              >
                <Text
                  style={[styles.tabLabel, selected ? styles.tabLabelActive : null]}
                >
                  {entry.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {tab === "overview" ? (
          <ScrollView
            contentContainerStyle={styles.body}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.accent}
                colors={[colors.accent]}
              />
            }
          >
            <IndicesSection
              indices={indices}
              isLoading={markets.isLoading}
              error={markets.error}
              onRetry={markets.refresh}
            />
            <FinanceNewsSection
              items={financeFeed.items}
              isLoading={financeFeed.isLoading}
              error={financeFeed.error}
              onRetry={financeFeed.refresh}
            />
          </ScrollView>
        ) : (
          <ComingSoon
            label={MARKET_TABS.find((t) => t.key === tab)?.label ?? "This section"}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

interface IndicesSectionProps {
  readonly indices: readonly MarketTick[];
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
}

function IndicesSection({
  indices,
  isLoading,
  error,
  onRetry,
}: IndicesSectionProps): React.JSX.Element {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        US Indices
      </Text>
      <View style={styles.card}>
        {isLoading && indices.length === 0 ? (
          <View style={styles.sectionState} accessibilityRole="progressbar">
            <ActivityIndicator color={colors.accent} />
          </View>
        ) : error !== null && indices.length === 0 ? (
          <SectionError message={error} onRetry={onRetry} />
        ) : indices.length === 0 ? (
          <Text style={styles.emptyNote}>No index data right now.</Text>
        ) : (
          indices.map((tick, index) => (
            <View key={tick.symbol}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <MarketRow tick={tick} />
            </View>
          ))
        )}
      </View>
    </View>
  );
}

interface FinanceNewsSectionProps {
  readonly items: readonly NewsItem[];
  readonly isLoading: boolean;
  readonly error: string | null;
  readonly onRetry: () => void;
}

function FinanceNewsSection({
  items,
  isLoading,
  error,
  onRetry,
}: FinanceNewsSectionProps): React.JSX.Element {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle} accessibilityRole="header">
        Finance News
      </Text>
      {isLoading && items.length === 0 ? (
        <View style={styles.sectionState} accessibilityRole="progressbar">
          <ActivityIndicator color={colors.accent} />
        </View>
      ) : error !== null && items.length === 0 ? (
        <SectionError message={error} onRetry={onRetry} />
      ) : items.length === 0 ? (
        <Text style={styles.emptyNote}>No finance stories yet.</Text>
      ) : (
        <View style={styles.newsList}>
          {items.map((item) => (
            <FeedCard key={item.id} item={item} />
          ))}
        </View>
      )}
    </View>
  );
}

interface SectionErrorProps {
  readonly message: string;
  readonly onRetry: () => void;
}

function SectionError({ message, onRetry }: SectionErrorProps): React.JSX.Element {
  return (
    <View style={styles.sectionState}>
      <Text style={styles.emptyNote}>{message}</Text>
      <TouchableOpacity
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Retry"
        style={styles.retryButton}
      >
        <Text style={styles.retryLabel}>Retry</Text>
      </TouchableOpacity>
    </View>
  );
}

function ComingSoon({ label }: { label: string }): React.JSX.Element {
  return (
    <View style={styles.center}>
      <Text style={styles.comingTitle}>{label} coming soon</Text>
      <Text style={styles.emptyNote}>
        This section lands in a later phase.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
  },
  title: {
    color: colors.textPrimary,
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    letterSpacing: -0.5,
  },
  tabsRow: {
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
  tabLabel: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  tabLabelActive: {
    color: colors.onAccent,
    fontWeight: fontWeight.semibold,
  },
  body: {
    padding: spacing.lg,
    gap: spacing.xl,
  },
  section: {
    gap: spacing.md,
  },
  sectionTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    overflow: "hidden",
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginHorizontal: spacing.lg,
  },
  newsList: {
    gap: spacing.lg,
  },
  sectionState: {
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
  },
  emptyNote: {
    color: colors.textSecondary,
    fontSize: fontSize.sm,
    textAlign: "center",
    paddingVertical: spacing.lg,
    paddingHorizontal: spacing.lg,
  },
  retryButton: {
    paddingHorizontal: spacing.xl,
    paddingVertical: spacing.md,
    borderRadius: radius.md,
    backgroundColor: colors.accent,
    minHeight: 44,
    justifyContent: "center",
  },
  retryLabel: {
    color: colors.onAccent,
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
  },
  comingTitle: {
    color: colors.textPrimary,
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
  },
});
