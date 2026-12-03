/**
 * AppShell — owns the active bottom-nav tab and renders the matching screen
 * above a single persistent `BottomNav`. The Feed and Markets tabs are live;
 * Saved, Alerts, and Settings are placeholder stubs. The switch is exhaustive
 * over `NavTab` so a new tab forces a compile error here.
 */

import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { colors } from "../theme/index.js";
import { BottomNav, type NavTab } from "../components/BottomNav.js";
import { FeedScreen } from "./FeedScreen.js";
import { MarketsScreen } from "./MarketsScreen.js";
import { PlaceholderScreen } from "./PlaceholderScreen.js";

function renderScreen(tab: NavTab): React.JSX.Element {
  switch (tab) {
    case "feed":
      return <FeedScreen />;
    case "markets":
      return <MarketsScreen />;
    case "saved":
      return <PlaceholderScreen title="Saved" />;
    case "alerts":
      return <PlaceholderScreen title="Alerts" />;
    case "settings":
      return <PlaceholderScreen title="Settings" />;
    default:
      return assertNever(tab);
  }
}

/** Compile-time exhaustiveness guard over `NavTab`. */
function assertNever(value: never): never {
  throw new Error(`Unhandled nav tab: ${String(value)}`);
}

export function AppShell(): React.JSX.Element {
  const [tab, setTab] = useState<NavTab>("feed");

  return (
    <View style={styles.root}>
      <View style={styles.content}>{renderScreen(tab)}</View>
      <BottomNav active={tab} onChange={setTab} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
  },
  content: {
    flex: 1,
  },
});
