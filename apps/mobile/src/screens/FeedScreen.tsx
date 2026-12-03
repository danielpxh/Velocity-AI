/**
 * FeedScreen — the Briefed screen.
 *
 * Composes the header + live badge, search bar, sector tabs, market ticker
 * strip, the scrollable feed (a FlatList with infinite scroll), and the bottom
 * navigation. Feed data and pagination are owned by `useFeed`; this screen only
 * wires the pieces together and handles the loading / error / empty states.
 *
 * Phase 1: the Feed tab is live; the other bottom-nav tabs are stubs. The
 * ticker is empty (Phase 3), so the strip renders its placeholder.
 */

import { useCallback, useState } from "react";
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
import { BottomNav, type NavTab } from "../components/BottomNav.js";
import {
  FeedEmpty,
  FeedError,
  FeedLoading,
} from "../components/FeedStates.js";
import { ListFooter } from "../components/ListFooter.js";

export function FeedScreen(): React.JSX.Element {
  const feed = useFeed(null);
  const [navTab, setNavTab] = useState<NavTab>("feed");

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
        <FeedHeader />
        <SearchBar />
        <SectorTabs active={feed.sector} onChange={feed.setSector} />
        <TickerStrip ticks={[]} />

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

        <BottomNav active={navTab} onChange={setNavTab} />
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
