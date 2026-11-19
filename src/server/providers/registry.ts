/**
 * Selects the PriceProvider for an item. Real integrations are registered
 * here once their documentation and credentials are verified:
 * - Duffel (flights): when DUFFEL_ACCESS_TOKEN is set (test mode unless
 *   DUFFEL_ALLOW_LIVE=true and a live token is used).
 * - Best Buy: not connected yet; fails honestly with NOT_CONFIGURED.
 * No price is ever invented.
 */
import { coreEnv, duffelConfigured } from "@/lib/env";
import { getDb } from "@/lib/db";
import type { WatchlistItem } from "@/lib/db/schema";
import { ProviderError, type PriceProvider } from "@/domain/providers/types";
import { searchFlights } from "@/server/flights/search";
import { createDuffelProvider } from "./duffel/provider";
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

/**
 * Data origin for a new item with this provider: demo for the mock provider,
 * test for a Duffel test token, live otherwise.
 */
export function originFor(providerKey: string): "live" | "demo" | "test" {
  if (providerKey === "mock") return "demo";
  if (providerKey === "duffel" && process.env.DUFFEL_ACCESS_TOKEN?.startsWith("duffel_test_")) return "test";
  return "live";
}

let duffel: PriceProvider | undefined;

export function getProvider(item: Pick<WatchlistItem, "provider" | "category">): PriceProvider {
  if (item.provider === "mock") {
    if (!demoModeEnabled()) throw new ProviderError("NOT_CONFIGURED", "Demo data is disabled in this deployment.");
    return mockProvider;
  }
  if (item.provider === "duffel" && duffelConfigured()) {
    duffel ??= createDuffelProvider((request) => searchFlights(getDb(), request));
    return duffel;
  }
  return notConnected(item.provider);
}
