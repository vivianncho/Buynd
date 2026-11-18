/**
 * Selects the PriceProvider for an item. Real integrations (Best Buy, Duffel)
 * are registered here once their documentation and credentials are verified.
 * Until then they fail honestly with NOT_CONFIGURED; no price is invented.
 */
import { coreEnv } from "@/lib/env";
import type { WatchlistItem } from "@/lib/db/schema";
import { ProviderError, type PriceProvider } from "@/domain/providers/types";
import { mockProvider } from "./mock";

const DISPLAY: Record<string, string> = { bestbuy: "Best Buy", duffel: "Duffel", mock: "Demo data" };

export const providerDisplayName = (key: string) => DISPLAY[key] ?? key;

function notConnected(key: string): PriceProvider {
  return {
    providerName: key,
    displayName: providerDisplayName(key),
    origin: "live",
    supports: (item) => item.provider === key,
    async validateItem(input) {
      return { ok: true, normalized: input };
    },
    async getCurrentPrice() {
      throw new ProviderError(
        "NOT_CONFIGURED",
        `${providerDisplayName(key)} price retrieval is not connected in this deployment yet.`,
      );
    },
  };
}

export function demoModeEnabled(): boolean {
  return coreEnv().DEMO_MODE;
}

/** Provider key to assign to a newly added item. */
export function providerKeyFor(category: "flight" | "electronics"): string {
  if (demoModeEnabled()) return "mock";
  return category === "flight" ? "duffel" : "bestbuy";
}

export function getProvider(item: Pick<WatchlistItem, "provider" | "category">): PriceProvider {
  if (item.provider === "mock") {
    if (!demoModeEnabled()) throw new ProviderError("NOT_CONFIGURED", "Demo data is disabled in this deployment.");
    return mockProvider;
  }
  return notConnected(item.provider);
}
