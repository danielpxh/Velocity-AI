/**
 * FeedCard — dispatcher that renders the right card for a `NewsItem` by its
 * `kind`. Tweets get the TweetCard; articles and market items (Phase 1 has no
 * dedicated market card yet) get the ArticleCard. The switch is exhaustive
 * over `ItemKind` so a new kind forces a compile error here.
 */

import type { ItemKind, NewsItem } from "@velocity/schema";
import { ArticleCard } from "./ArticleCard.js";
import { TweetCard } from "./TweetCard.js";

export interface FeedCardProps {
  readonly item: NewsItem;
}

export function FeedCard({ item }: FeedCardProps): React.JSX.Element {
  const kind: ItemKind = item.kind;
  switch (kind) {
    case "tweet":
      return <TweetCard item={item} />;
    case "article":
    case "market":
      return <ArticleCard item={item} />;
    default:
      return assertNever(kind);
  }
}

/** Compile-time exhaustiveness guard over `ItemKind`. */
function assertNever(value: never): never {
  throw new Error(`Unhandled item kind: ${String(value)}`);
}
