/**
 * The price-check pipeline shared by the scheduled worker and manual refresh:
 *   provider → validate → store observation (idempotent) → stats → score →
 *   schedule next check.
 * Failures are recorded on the item; no price is stored on failure.
 */
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { buyScores, priceObservations, watchlistItems, type WatchlistItem } from "@/lib/db/schema";
import { nextFlightCheckIntervalMs, scheduleConfig } from "@/config/schedule";
import { ProviderError, type NormalizedPriceObservation } from "@/domain/providers/types";
import { calculateBuyScore } from "@/domain/scoring/score";
import { computeStats, isImplausible } from "@/domain/stats/stats";
import { demoPriceAt } from "@/server/providers/mock";
import { getProvider } from "@/server/providers/registry";

const DAY = 86_400_000;

export type RefreshResult =
  | { ok: true; observationId: string | null; duplicate: boolean }
  | { ok: false; code: string; message: string; retryable: boolean; retryAfterSeconds?: number };

export function nextCheckAt(item: Pick<WatchlistItem, "category" | "metadata">, now: Date): Date {
  if (item.category === "flight") {
    const dep = (item.metadata as { departureDate?: string }).departureDate;
    const days = dep ? (Date.parse(`${dep}T00:00:00Z`) - now.getTime()) / DAY : 60;
    return new Date(now.getTime() + nextFlightCheckIntervalMs(days));
  }
  return new Date(now.getTime() + scheduleConfig.electronics.intervalMs);
}

function validateObservation(item: WatchlistItem, o: NormalizedPriceObservation) {
  if (!Number.isSafeInteger(o.priceMinor) || o.priceMinor <= 0)
    throw new ProviderError("INVALID_RESPONSE", "Provider returned a missing or non-positive price.");
  if (!/^[A-Z]{3}$/.test(o.currency))
    throw new ProviderError("INVALID_RESPONSE", "Provider returned an invalid currency.");
  if (o.currency !== item.currency)
    throw new ProviderError("INVALID_RESPONSE", `Provider returned ${o.currency}; this item tracks ${item.currency}.`);
  // Never mix live, demo and test-mode prices in one item's history.
  if (o.origin !== item.origin)
    throw new ProviderError(
      "NOT_CONFIGURED",
      `This item tracks ${item.origin} prices, but the provider now returns ${o.origin} prices. Add the item again to track them.`,
    );
  if (item.trackingMode !== "cheapest_comparable" && o.itemSignature !== item.itemSignature)
    throw new ProviderError("ITINERARY_CHANGED", "The provider returned a different itinerary or product.");
}

/** Recomputes and stores the Buy Score from all stored observations. */
export async function recalculateScore(db: Database, itemId: string, observationId: string | null, now = new Date()) {
  const rows = await db
    .select({
      priceMinor: priceObservations.priceMinor,
      currency: priceObservations.currency,
      observedAt: priceObservations.observedAt,
      flaggedAnomaly: priceObservations.flaggedAnomaly,
    })
    .from(priceObservations)
    .where(eq(priceObservations.watchlistItemId, itemId));
  const stats = computeStats(rows, now);
  if (!stats) return null;
  const [item] = await db.select({ category: watchlistItems.category }).from(watchlistItems).where(eq(watchlistItems.id, itemId));
  const result = calculateBuyScore({
    currentPrice: stats.currentPrice,
    sevenDayAverage: stats.sevenDayAverage,
    thirtyDayAverage: stats.thirtyDayAverage,
    trackedLow: stats.trackedLow,
    trackedHigh: stats.trackedHigh,
    recentChangePercentage: stats.recentChangePct,
    observationCount: stats.observationCount,
    trackingDurationDays: stats.trackingDurationDays,
    category: item.category,
  });
  const [score] = await db
    .insert(buyScores)
    .values({
      watchlistItemId: itemId,
      priceObservationId: observationId,
      score: result.score,
      recommendation: result.recommendation,
      explanation: result.explanation,
      scoreBreakdown: result.breakdown,
      confidence: result.confidence,
      observationCount: stats.observationCount,
      modelVersion: result.modelVersion,
      calculatedAt: now,
    })
    .returning();
  return score;
}

export async function refreshItem(db: Database, item: WatchlistItem, dedupeKey: string, now = new Date()): Promise<RefreshResult> {
  try {
    const provider = getProvider(item);
    const obs = await provider.getCurrentPrice(item);
    validateObservation(item, obs);

    const recent = await db
      .select({ p: priceObservations.priceMinor })
      .from(priceObservations)
      .where(and(eq(priceObservations.watchlistItemId, item.id), eq(priceObservations.flaggedAnomaly, false)))
      .orderBy(desc(priceObservations.observedAt))
      .limit(10);

    const [inserted] = await db
      .insert(priceObservations)
      .values({
        watchlistItemId: item.id,
        priceMinor: obs.priceMinor,
        currency: obs.currency,
        availability: obs.availability,
        source: obs.source,
        sourceExternalId: obs.externalItemId,
        itemSignature: obs.itemSignature,
        sourceMetadata: obs.metadata,
        priceIncludesTaxes: obs.priceIncludesTaxes ?? null,
        priceIncludesFees: obs.priceIncludesFees ?? null,
        offerExpiresAt: obs.expiresAt ?? null,
        origin: obs.origin,
        flaggedAnomaly: isImplausible(obs.priceMinor, recent.map((r) => r.p)),
        dedupeKey,
        observedAt: obs.checkedAt,
      })
      .onConflictDoNothing()
      .returning({ id: priceObservations.id });

    if (inserted) await recalculateScore(db, item.id, inserted.id, now);
    await db
      .update(watchlistItems)
      .set({ lastSuccessfulCheckAt: now, lastErrorCode: null, nextCheckAt: nextCheckAt(item, now) })
      .where(eq(watchlistItems.id, item.id));
    return { ok: true, observationId: inserted?.id ?? null, duplicate: !inserted };
  } catch (err) {
    const pe =
      err instanceof ProviderError
        ? err
        : new ProviderError("PROVIDER_UNAVAILABLE", "Unexpected error while checking the price.");
    if (!(err instanceof ProviderError)) console.error("refreshItem failed", { itemId: item.id, name: (err as Error)?.name });
    await db
      .update(watchlistItems)
      .set({ lastFailedCheckAt: now, lastErrorCode: pe.code })
      .where(eq(watchlistItems.id, item.id));
    return { ok: false, code: pe.code, message: pe.safeMessage, retryable: pe.retryable, retryAfterSeconds: pe.retryAfterSeconds };
  }
}

/**
 * DEMO ONLY: writes a labelled demo price history (every 12 hours for
 * `days` days) so charts and scores can be explored immediately. Refuses to
 * run on anything but a demo item.
 */
export async function backfillDemoHistory(db: Database, item: WatchlistItem, days = 45, now = new Date()) {
  if (item.origin !== "demo" || item.provider !== "mock") throw new Error("backfill is only allowed for demo items");
  const step = 12 * 3_600_000;
  const rows = [];
  for (let t = now.getTime() - days * DAY; t < now.getTime() - step / 2; t += step) {
    const at = new Date(t);
    rows.push({
      watchlistItemId: item.id,
      priceMinor: demoPriceAt(item.itemSignature, item.category, at),
      currency: "USD",
      availability: "available" as const,
      source: "Demo data",
      itemSignature: item.itemSignature,
      priceIncludesTaxes: item.category === "flight" ? true : null,
      priceIncludesFees: item.category === "flight" ? true : null,
      origin: "demo" as const,
      dedupeKey: `demo-backfill:${t}`,
      observedAt: at,
    });
  }
  if (rows.length) await db.insert(priceObservations).values(rows).onConflictDoNothing();
}
