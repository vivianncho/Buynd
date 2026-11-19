/**
 * DuffelFlightProvider. Both tracking modes (docs/MVP_REQUIREMENTS.md §7):
 *
 * - cheapest_comparable: search, filter to the item's constraints, store the
 *   cheapest matching offer and which itinerary it was.
 * - exact_itinerary: search, store a price only if an offer with the item's
 *   itinerary signature exists; otherwise ITINERARY_CHANGED /
 *   NO_MATCHING_OFFER and nothing is stored.
 *
 * Offer ids are stored as source_external_id only, never as identity.
 */
import { z } from "zod";
import type { WatchlistItem } from "@/lib/db/schema";
import { ProviderError, type NormalizedPriceObservation, type PriceProvider } from "@/domain/providers/types";
import { filterOffers } from "@/domain/flights/filter";
import type { FlightConstraints, FlightOffer, FlightSearchRequest } from "@/domain/flights/types";
import { CABINS } from "@/domain/validation";

export type FlightSearch = (request: FlightSearchRequest) => Promise<{ mode: "test" | "live"; offers: FlightOffer[]; searchedAt: Date }>;

const itemMetaSchema = z.object({
  origin: z.string().regex(/^[A-Z]{3}$/),
  destination: z.string().regex(/^[A-Z]{3}$/),
  departureDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  returnDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  passengers: z.number().int().min(1).max(9),
  cabin: z.enum(CABINS),
  nonstopOnly: z.boolean(),
  airline: z.string().regex(/^[A-Z0-9]{2}$/).optional(),
});

export function flightConstraints(item: Pick<WatchlistItem, "metadata" | "currency">): FlightConstraints {
  const m = itemMetaSchema.safeParse(item.metadata);
  if (!m.success) throw new ProviderError("INVALID_INPUT", "This flight's saved search details are incomplete.");
  return { ...m.data, currency: item.currency };
}

export const searchRequestOf = (c: FlightConstraints): FlightSearchRequest => ({
  origin: c.origin,
  destination: c.destination,
  departureDate: c.departureDate,
  returnDate: c.returnDate,
  passengers: c.passengers,
  cabin: c.cabin,
  nonstopOnly: c.nonstopOnly,
});

/** Sanitized summary of the itinerary behind a price, stored in source_metadata. */
export function itineraryMetadata(o: FlightOffer) {
  return {
    airline: o.ownerName,
    airlineCode: o.ownerIata,
    cabin: o.cabin,
    stops: o.stops,
    checkedBags: o.checkedBags,
    baseMinor: o.baseMinor,
    taxMinor: o.taxMinor,
    slices: o.slices.map((s) => ({
      origin: s.origin,
      destination: s.destination,
      segments: s.segments.map((g) => ({
        flight: `${g.marketingCarrier} ${g.flightNumber}`,
        operatedBy: g.operatingCarrier,
        origin: g.origin,
        destination: g.destination,
        departingAt: g.departingAt,
        arrivingAt: g.arrivingAt,
      })),
    })),
  };
}

export function createDuffelProvider(search: FlightSearch, now: () => Date = () => new Date()): PriceProvider {
  return {
    providerName: "duffel",
    displayName: "Duffel",
    origin: "live",
    supports: (item) => item.provider === "duffel" && item.category === "flight",
    async validateItem(input) {
      return { ok: true, normalized: input };
    },
    async getCurrentPrice(item: WatchlistItem): Promise<NormalizedPriceObservation> {
      if (item.category !== "flight") throw new ProviderError("UNSUPPORTED", "Duffel prices flights only.");
      const c = flightConstraints(item);
      if (c.departureDate < now().toISOString().slice(0, 10))
        throw new ProviderError("INVALID_INPUT", "This flight's departure date has passed.");

      const result = await search(searchRequestOf(c));
      const matching = filterOffers(result.offers, c);
      let chosen: FlightOffer | undefined;
      if (item.trackingMode === "exact_itinerary") {
        chosen = matching.find((o) => o.signature === item.itemSignature);
        if (!chosen)
          throw matching.length > 0
            ? new ProviderError("ITINERARY_CHANGED", "This exact itinerary isn’t currently offered. No price was recorded.")
            : new ProviderError("NO_MATCHING_OFFER", "No offer currently matches this trip. No price was recorded.");
      } else {
        chosen = matching[0];
        if (!chosen) throw new ProviderError("NO_MATCHING_OFFER", "No offer currently matches this trip’s dates, cabin and stops. No price was recorded.");
      }

      return {
        externalItemId: chosen.offerId,
        itemSignature: chosen.signature,
        priceMinor: chosen.totalMinor,
        currency: chosen.currency,
        availability: "available",
        source: result.mode === "test" ? "Duffel (test mode)" : "Duffel",
        checkedAt: result.searchedAt,
        expiresAt: chosen.expiresAt ? new Date(chosen.expiresAt) : undefined,
        priceIncludesTaxes: chosen.priceIncludesTaxes ?? undefined,
        priceIncludesFees: undefined,
        origin: result.mode === "test" ? "test" : "live",
        metadata: itineraryMetadata(chosen),
      };
    },
  };
}
