/**
 * App root. Phase 1 renders the Briefed feed directly; a navigator for the
 * other bottom-nav destinations lands in later phases.
 */

import { StatusBar } from "expo-status-bar";
import { FeedScreen } from "./src/screens/FeedScreen.js";

export default function App(): React.JSX.Element {
  return (
    <>
      <StatusBar style="light" />
      <FeedScreen />
    </>
  );
}
