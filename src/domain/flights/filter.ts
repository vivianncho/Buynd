/**
 * Applies an item's constraints to normalized offers. An offer is kept only
 * if it is exactly the trip the user asked for: same airports and dates for
 * every slice, the right passenger count, cabin on every segment, currency,
 * and (optionally) nonstop and a single marketing airline.
 */
import type { FlightConstraints, FlightOffer } from "./types";

export function matchesConstraints(o: FlightOffer, c: FlightConstraints): boolean {
  const expected = [
    { origin: c.origin, destination: c.destination, date: c.departureDate },
    ...(c.returnDate ? [{ origin: c.destination, destination: c.origin, date: c.returnDate }] : []),
  ];
  if (o.slices.length !== expected.length) return false;
  if (o.passengerCount !== c.passengers) return false;
  if (o.currency !== c.currency) return false;
  if (o.cabin !== c.cabin) return false;
  for (let i = 0; i < expected.length; i++) {
    const slice = o.slices[i];
    const want = expected[i];
    const first = slice.segments[0];
    const last = slice.segments.at(-1);
    if (!first || !last) return false;
    if (first.origin !== want.origin || last.destination !== want.destination) return false;
    if (first.departingAt.slice(0, 10) !== want.date) return false;
    if (c.nonstopOnly && slice.segments.length !== 1) return false;
    if (c.airline && slice.segments.some((s) => s.marketingCarrier !== c.airline)) return false;
  }
  return true;
}

/** Matching offers, cheapest first; ties broken by signature so the choice is deterministic. */
export function filterOffers(offers: FlightOffer[], c: FlightConstraints): FlightOffer[] {
  return offers
    .filter((o) => matchesConstraints(o, c))
    .sort((a, b) => a.totalMinor - b.totalMinor || (a.signature < b.signature ? -1 : a.signature > b.signature ? 1 : 0));
}

/**
 * One offer per itinerary signature (the cheapest), for the exact-itinerary
 * picker; the same flights can be offered at several fares.
 */
export function uniqueItineraries(sortedOffers: FlightOffer[]): FlightOffer[] {
  const seen = new Set<string>();
  return sortedOffers.filter((o) => (seen.has(o.signature) ? false : (seen.add(o.signature), true)));
}
