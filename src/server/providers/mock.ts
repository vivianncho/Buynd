/**
 * DEMO PROVIDER — produces clearly labelled demonstration prices.
 *
 * Registered only when DEMO_MODE=true (never in production; env validation
 * refuses that combination). Every observation it returns has origin "demo"
 * and the UI labels it DEMO DATA. Prices are a deterministic function of the
 * item signature and time, so history and "current" prices are consistent.
 */
import type { WatchlistItem } from "@/lib/db/schema";
import { ProviderError, type NormalizedPriceObservation, type PriceProvider } from "@/domain/providers/types";

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const rand = (seed: number) => {
  // mulberry32 single step
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const DAY = 86_400_000;

/** Deterministic demo price in cents for a signature at time t. */
export function demoPriceAt(signature: string, category: "flight" | "electronics", t: Date): number {
  const h = hash(signature);
  const base =
    category === "flight" ? 15000 + (h % 50000) : 19900 + (h % 130000); // $150–650 / $199–1,499
  const days = t.getTime() / DAY;
  const phase = (h % 1000) / 1000;
  const wave = 0.07 * Math.sin(2 * Math.PI * (days / (18 + (h % 17)) + phase));
  const slow = 0.05 * Math.sin(2 * Math.PI * (days / 61 + phase * 3));
  const bucket = Math.floor(t.getTime() / (6 * 3_600_000));
  const noise = (rand(h ^ bucket) - 0.5) * 0.03;
  const price = base * (1 + wave + slow + noise);
  // Electronics prices end in .99; flights in whole dollars.
  return category === "flight" ? Math.round(price / 100) * 100 : Math.max(999, Math.floor(price / 100) * 100 + 99);
}

export const mockProvider: PriceProvider = {
  providerName: "mock",
  displayName: "Demo data",
  origin: "demo",
  supports: (item) => item.provider === "mock",
  async validateItem(input) {
    return { ok: true, normalized: input };
  },
  async getCurrentPrice(item: WatchlistItem): Promise<NormalizedPriceObservation> {
    if (item.category !== "flight" && item.category !== "electronics")
      throw new ProviderError("UNSUPPORTED", "Unsupported category");
    const now = new Date();
    return {
      externalItemId: item.externalId ?? item.id,
      itemSignature: item.itemSignature,
      priceMinor: demoPriceAt(item.itemSignature, item.category, now),
      currency: "USD",
      availability: "available",
      source: "Demo data",
      checkedAt: now,
      expiresAt: item.category === "flight" ? new Date(now.getTime() + 30 * 60_000) : undefined,
      priceIncludesTaxes: item.category === "flight" ? true : undefined,
      priceIncludesFees: item.category === "flight" ? true : undefined,
      origin: "demo",
      metadata: {},
    };
  },
};
