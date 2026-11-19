/**
 * Offers for the exact-itinerary picker. Uses the shared search cache, so
 * showing the list and confirming a choice in the same window cost one
 * provider search. The browser only ever sends back an itinerary signature;
 * the server re-derives the offer from its own search before saving.
 */
import type { Database } from "@/lib/db";
import { filterOffers, uniqueItineraries } from "@/domain/flights/filter";
import type { FlightOffer, OfferChoice } from "@/domain/flights/types";
import type { FlightInput } from "@/domain/validation";
import { searchRequestOf } from "@/server/providers/duffel/provider";
import { searchFlights, type SearchDeps } from "./search";

export const MAX_CHOICES = 10;

export const toChoice = (o: FlightOffer): OfferChoice => ({
  signature: o.signature,
  totalMinor: o.totalMinor,
  currency: o.currency,
  includesTaxes: o.priceIncludesTaxes === true,
  expiresAt: o.expiresAt,
  airline: o.ownerName,
  stops: o.stops,
  checkedBags: o.checkedBags,
  slices: o.slices.map((s) => ({
    segments: s.segments.map((g) => ({
      flight: `${g.marketingCarrier} ${g.flightNumber}`,
      origin: g.origin,
      destination: g.destination,
      departingAt: g.departingAt,
      arrivingAt: g.arrivingAt,
    })),
  })),
});

export function constraintsOf(f: FlightInput) {
  return {
    origin: f.origin,
    destination: f.destination,
    departureDate: f.departureDate,
    returnDate: f.returnDate,
    passengers: f.passengers,
    cabin: f.cabin,
    nonstopOnly: f.nonstopOnly,
    airline: f.airline,
    currency: "USD",
  };
}

/** Matching itineraries for the user's validated input, cheapest first, one per signature. */
export async function itineraryChoices(db: Database, f: FlightInput, deps: SearchDeps = {}) {
  const c = constraintsOf(f);
  const result = await searchFlights(db, searchRequestOf(c), deps);
  return { mode: result.mode, offers: uniqueItineraries(filterOffers(result.offers, c)) };
}
