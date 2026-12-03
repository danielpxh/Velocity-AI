/**
 * App root. Renders the bottom-nav shell, which owns the active tab and swaps
 * between the Feed and Markets screens (Saved / Alerts / Settings are stubs).
 */

import { StatusBar } from "expo-status-bar";
import { AppShell } from "./src/screens/AppShell.js";

export default function App(): React.JSX.Element {
  return (
    <>
      <StatusBar style="light" />
      <AppShell />
    </>
  );
}
