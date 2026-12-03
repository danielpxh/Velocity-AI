/**
 * FeedScreen — the Briefed screen.
 *
 * Composes the header + live badge, search bar, sector tabs, market ticker
 * strip, and the scrollable feed (a FlatList with infinite scroll). Feed data,
 * pagination, and the ticker are owned by `useFeed`; this screen only wires the
 * pieces together and handles the loading / error / empty states.
 *
 * The bottom navigation lives in `AppShell`, which hosts this screen. The
 * ticker is populated from `FeedResponse.ticker` (Phase 3); the strip renders
 * its placeholder only while that array is empty.
 */

import { useCallback } from "react";
import {
  FlatList,
  type ListRenderItemInfo,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native";
import type { NewsItem } from "@velocity/schema";
import { colors, spacing } from "../theme/index.js";
import { useFeed } from "../hooks/useFeed.js";
import { FeedHeader } from "../components/FeedHeader.js";
import { SearchBar } from "../components/SearchBar.js";
import { SectorTabs } from "../components/SectorTabs.js";
import { TickerStrip } from "../components/TickerStrip.js";
import { FeedCard } from "../components/FeedCard.js";
import {
  FeedEmpty,
  FeedError,
  FeedLoading,
} from "../components/FeedStates.js";
import { ListFooter } from "../components/ListFooter.js";

export function FeedScreen(): React.JSX.Element {
  const feed = useFeed(null);

  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<NewsItem>) => <FeedCard item={item} />,
    [],
  );

  const keyExtractor = useCallback((item: NewsItem) => item.id, []);

  const showInitialLoading = feed.isLoading && feed.items.length === 0;
  const showError = feed.error !== null && feed.items.length === 0;
  const showEmpty =
    !feed.isLoading && feed.error === null && feed.items.length === 0;

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.container}>
        <FeedHeader live={feed.isLive} />
        <SearchBar />
        <SectorTabs active={feed.sector} onChange={feed.setSector} />
        <TickerStrip ticks={feed.ticker} />

        {showInitialLoading ? (
          <FeedLoading />
        ) : showError ? (
          <FeedError
            message={feed.error ?? "Unknown error"}
            onRetry={feed.refresh}
          />
        ) : showEmpty ? (
          <FeedEmpty />
        ) : (
          <FlatList
            data={feed.items as NewsItem[]}
            renderItem={renderItem}
            keyExtractor={keyExtractor}
            contentContainerStyle={styles.list}
            onEndReachedThreshold={0.6}
            onEndReached={feed.loadMore}
            showsVerticalScrollIndicator={false}
            ListFooterComponent={
              <ListFooter
                loading={feed.isLoadingMore}
                exhausted={feed.isExhausted && feed.items.length > 0}
              />
            }
            refreshControl={
              <RefreshControl
                refreshing={feed.isRefreshing}
                onRefresh={feed.refresh}
                tintColor={colors.accent}
                colors={[colors.accent]}
              />
            }
          />
        )}
      </View>
    </SafeAreaView>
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
  list: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
});
