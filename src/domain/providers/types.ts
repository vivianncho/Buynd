/**
 * Provider-independent price retrieval contract.
 *
 * Every provider (Best Buy, Duffel, the labelled mock provider, and future
 * ones) converts its own response format into NormalizedPriceObservation
 * BEFORE anything reaches storage, statistics, scoring or the UI. Code
 * outside src/server/providers/<provider> must never read provider-specific
 * response shapes.
 */
import type { WatchlistItem } from "@/lib/db/schema";

export type Availability = "available" | "unavailable" | "unknown";

export type ValidationResult =
  | { ok: true; normalized: Record<string, unknown> }
  | { ok: false; code: ProviderErrorCode; message: string };

export type NormalizedPriceObservation = {
  /** Provider's id for what was priced (SKU, offer id). May be temporary. */
  externalItemId: string;
  /** Stable identity used to decide whether two observations are comparable. */
  itemSignature: string;
  /** Integer minor units. Always > 0. */
  priceMinor: number;
  currency: string;
  availability: Availability;
  /** Display name of the source, e.g. "Best Buy". */
  source: string;
  sourceUrl?: string;
  checkedAt: Date;
  /** When the underlying offer stops being bookable (flights). */
  expiresAt?: Date;
  /** undefined = unknown; never assume. */
  priceIncludesTaxes?: boolean;
  priceIncludesFees?: boolean;
  /** "test" = provider sandbox (e.g. Duffel test mode): real API call, not a real price. */
  origin: "live" | "demo" | "test";
  /** Sanitized, minimal fields needed for display. No raw payloads. */
  metadata: Record<string, unknown>;
};

/**
 * Error codes are part of the contract so the worker can decide whether to
 * retry. Permanent errors are never retried.
 */
export type ProviderErrorCode =
  | "INVALID_INPUT" // permanent
  | "UNSUPPORTED" // permanent (e.g. unsupported retailer)
  | "NOT_FOUND" // permanent (SKU discontinued, route not served)
  | "NO_MATCHING_OFFER" // transient for flights: none match right now
  | "ITINERARY_CHANGED" // exact itinerary no longer offered
  | "RATE_LIMITED" // transient, respect retryAfter
  | "PROVIDER_UNAVAILABLE" // transient (5xx, timeout)
  | "INVALID_RESPONSE" // provider returned something we refuse to store
  | "AUTH_FAILED" // permanent until credentials change
  | "NOT_CONFIGURED"; // provider integration not connected in this deployment

const PERMANENT: ReadonlySet<ProviderErrorCode> = new Set([
  "INVALID_INPUT",
  "UNSUPPORTED",
  "NOT_FOUND",
  "AUTH_FAILED",
  "NOT_CONFIGURED",
]);

export class ProviderError extends Error {
  readonly retryable: boolean;
  constructor(
    readonly code: ProviderErrorCode,
    /** Safe for logs and users: no secrets, tokens or payloads. */
    readonly safeMessage: string,
    readonly retryAfterSeconds?: number,
  ) {
    super(`${code}: ${safeMessage}`);
    this.name = "ProviderError";
    this.retryable = !PERMANENT.has(code);
  }
}

export interface PriceProvider {
  /** Stable key stored in watchlist_items.provider, e.g. "bestbuy". */
  readonly providerName: string;
  /** Human-readable attribution, e.g. "Best Buy". */
  readonly displayName: string;
  readonly origin: "live" | "demo" | "test";
  supports(item: Pick<WatchlistItem, "category" | "provider">): boolean;
  /** Server-side validation of user input before an item is saved. */
  validateItem(input: Record<string, unknown>): Promise<ValidationResult>;
  /** Throws ProviderError on failure. Never returns a fabricated price. */
  getCurrentPrice(item: WatchlistItem): Promise<NormalizedPriceObservation>;
}
