/**
 * Read models for the UI. All queries are scoped by the session user's id.
 * Statistics and scores come from the domain modules; nothing here invents data.
 */
import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "@/lib/db";
import {
  buyScores,
  priceObservations,
  watchlistItems,
  type BuyScore,
  type PriceObservation,
  type WatchlistItem,
} from "@/lib/db/schema";
import { scheduleConfig } from "@/config/schedule";
import { computeStats, isStale, type PriceStats } from "@/domain/stats/stats";
import { providerDisplayName } from "@/server/providers/registry";

export type ItemView = {
  item: WatchlistItem;
  stats: PriceStats | null;
  score: BuyScore | null;
  previousScore: BuyScore | null;
  latest: PriceObservation | null;
  spark: number[];
  stale: boolean;
  sourceName: string;
};

function buildView(item: WatchlistItem, obs: PriceObservation[], scores: BuyScore[], now: Date): ItemView {
  const stats = computeStats(obs, now);
  const latest = obs.length ? obs[obs.length - 1] : null;
  const cutoff = now.getTime() - 30 * 86_400_000;
  return {
    item,
    stats,
    score: scores[0] ?? null,
    previousScore: scores[1] ?? null,
    latest,
    spark: obs.filter((o) => o.observedAt.getTime() >= cutoff && !o.flaggedAnomaly).map((o) => o.priceMinor),
    stale: isStale(latest?.observedAt, scheduleConfig.staleAfterMs[item.category], now),
    sourceName: latest?.source ?? providerDisplayName(item.provider),
  };
}

export async function getBuyListViews(db: Database, userId: string, now = new Date()): Promise<ItemView[]> {
  const items = await db.select().from(watchlistItems).where(eq(watchlistItems.userId, userId)).orderBy(desc(watchlistItems.createdAt));
  if (items.length === 0) return [];
  const ids = items.map((i) => i.id);
  const [obs, scores] = await Promise.all([
    db.select().from(priceObservations).where(inArray(priceObservations.watchlistItemId, ids)).orderBy(asc(priceObservations.observedAt)),
    db.select().from(buyScores).where(inArray(buyScores.watchlistItemId, ids)).orderBy(desc(buyScores.calculatedAt)),
  ]);
  return items.map((item) =>
    buildView(
      item,
      obs.filter((o) => o.watchlistItemId === item.id),
      scores.filter((s) => s.watchlistItemId === item.id).slice(0, 2),
      now,
    ),
  );
}

export async function getItemDetail(db: Database, userId: string, itemId: string, now = new Date()) {
  const [item] = await db
    .select()
    .from(watchlistItems)
    .where(and(eq(watchlistItems.id, itemId), eq(watchlistItems.userId, userId)))
    .limit(1);
  if (!item) return null;
  const [obs, scores] = await Promise.all([
    db.select().from(priceObservations).where(eq(priceObservations.watchlistItemId, item.id)).orderBy(asc(priceObservations.observedAt)),
    db.select().from(buyScores).where(eq(buyScores.watchlistItemId, item.id)).orderBy(desc(buyScores.calculatedAt)).limit(2),
  ]);
  return { ...buildView(item, obs, scores, now), observations: obs };
}

/** Ranking: active items with a usable score first (highest first). */
export function rankViews(views: ItemView[]): ItemView[] {
  const rankable = (v: ItemView) => v.item.active && v.score && v.score.recommendation !== "INSUFFICIENT_DATA";
  return [...views].sort((a, b) => {
    const ra = rankable(a) ? 1 : 0;
    const rb = rankable(b) ? 1 : 0;
    if (ra !== rb) return rb - ra;
    if (a.item.active !== b.item.active) return a.item.active ? -1 : 1;
    return (b.score?.score ?? -1) - (a.score?.score ?? -1);
  });
}

export const SORTS = {
  score: "Buy Score",
  drop: "Largest price drop",
  price: "Current price",
  updated: "Recently updated",
} as const;
export type SortKey = keyof typeof SORTS;

export function sortViews(views: ItemView[], sort: SortKey): ItemView[] {
  const ranked = rankViews(views);
  const val = (v: ItemView) => {
    switch (sort) {
      case "drop":
        return v.stats ? v.stats.changeSinceStartPct : Infinity; // most negative first
      case "price":
        return v.stats ? -v.stats.currentPrice : -Infinity; // highest first
      case "updated":
        return -(v.stats?.lastObservedAt.getTime() ?? 0);
      default:
        return 0;
    }
  };
  if (sort === "score") return ranked;
  return [...ranked].sort((a, b) => val(a) - val(b));
}
