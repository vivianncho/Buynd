import { describe, expect, it } from "vitest";
import { filterOffers, matchesConstraints, uniqueItineraries } from "@/domain/flights/filter";
import { canonicalItinerary, flightSearchKey, isItinerarySignature, itinerarySignature } from "@/domain/flights/signature";
import type { FlightConstraints, FlightOffer, FlightSegment } from "@/domain/flights/types";

const seg = (over: Partial<FlightSegment> = {}): FlightSegment => ({
  marketingCarrier: "AA",
  flightNumber: "1234",
  operatingCarrier: "AA",
  origin: "CLT",
  destination: "MIA",
  departingAt: "2027-01-20T08:05:00",
  arrivingAt: "2027-01-20T10:12:00",
  ...over,
});

function offer(over: Partial<FlightOffer> = {}, segments: FlightSegment[][] = [[seg()]]): FlightOffer {
  const base = {
    slices: segments.map((s) => ({ origin: s[0].origin, destination: s.at(-1)!.destination, segments: s })),
    cabin: "economy" as const,
    stops: segments.reduce((n, s) => n + s.length - 1, 0),
    checkedBags: 1 as number | null,
    ...over,
  };
  return {
    offerId: "off_1",
    totalMinor: 20000,
    currency: "USD",
    baseMinor: 17000,
    taxMinor: 3000,
    priceIncludesTaxes: true,
    expiresAt: null,
    ownerName: "American Airlines",
    ownerIata: "AA",
    passengerCount: 1,
    ...base,
    signature: itinerarySignature(base),
    ...over,
  };
}

const constraints = (over: Partial<FlightConstraints> = {}): FlightConstraints => ({
  origin: "CLT",
  destination: "MIA",
  departureDate: "2027-01-20",
  passengers: 1,
  cabin: "economy",
  nonstopOnly: false,
  currency: "USD",
  ...over,
});

describe("itinerary signature", () => {
  const shape = (segs: FlightSegment[], over: Partial<FlightOffer> = {}) => ({
    slices: [{ origin: segs[0].origin, destination: segs.at(-1)!.destination, segments: segs }],
    cabin: "economy" as FlightOffer["cabin"],
    stops: segs.length - 1,
    checkedBags: 1 as number | null,
    ...over,
  });

  it("follows the canonical format from the spec", () => {
    expect(canonicalItinerary(shape([seg()]))).toBe("0:AA-1234/AA|CLT-MIA|2027-01-20T08:05\nCABIN=ECONOMY|STOPS=0|BAGS=1");
  });

  it("is stable for the same flights (offer id, price and seconds formatting don't matter)", () => {
    const a = itinerarySignature(shape([seg()]));
    const b = itinerarySignature(shape([seg({ departingAt: "2027-01-20T08:05:00.000", flightNumber: "01234" })]));
    expect(a).toBe(b);
    expect(isItinerarySignature(a)).toBe(true);
    expect(offer({ offerId: "x", totalMinor: 1 }).signature).toBe(offer({ offerId: "y", totalMinor: 99999 }).signature);
  });

  it("changes when the flight number, departure time, cabin, bags or operator change", () => {
    const base = itinerarySignature(shape([seg()]));
    expect(itinerarySignature(shape([seg({ flightNumber: "1235" })]))).not.toBe(base);
    expect(itinerarySignature(shape([seg({ departingAt: "2027-01-20T09:05:00" })]))).not.toBe(base);
    expect(itinerarySignature(shape([seg()], { cabin: "business" }))).not.toBe(base);
    expect(itinerarySignature(shape([seg()], { checkedBags: 0 }))).not.toBe(base);
    expect(itinerarySignature(shape([seg()], { checkedBags: null }))).not.toBe(base);
    expect(itinerarySignature(shape([seg({ operatingCarrier: "AS" })]))).not.toBe(base);
    expect(itinerarySignature(shape([seg({ operatingCarrier: null })]))).not.toBe(base);
  });

  it("distinguishes a connection from a nonstop", () => {
    const nonstop = itinerarySignature(shape([seg()]));
    const viaAtl = itinerarySignature(shape([seg({ destination: "ATL" }), seg({ origin: "ATL", flightNumber: "77", departingAt: "2027-01-20T11:00:00" })]));
    expect(viaAtl).not.toBe(nonstop);
  });

  it("search key ignores the airline filter but not the stops setting", () => {
    const r = { origin: "CLT", destination: "MIA", departureDate: "2027-01-20", passengers: 1, cabin: "economy" as const, nonstopOnly: false };
    expect(flightSearchKey(r)).toBe("CLT-MIA|2027-01-20|OW|PAX=1|CABIN=ECONOMY|MAXCONN=DEFAULT");
    expect(flightSearchKey({ ...r, nonstopOnly: true })).not.toBe(flightSearchKey(r));
    expect(flightSearchKey({ ...r, returnDate: "2027-01-24" })).toContain("|2027-01-24|");
  });
});

describe("offer filtering", () => {
  it("keeps only offers that match route, date, passengers, cabin and currency", () => {
    const c = constraints();
    expect(matchesConstraints(offer(), c)).toBe(true);
    expect(matchesConstraints(offer({ cabin: "business" }), c)).toBe(false);
    expect(matchesConstraints(offer({ cabin: "mixed" }), c)).toBe(false);
    expect(matchesConstraints(offer({ currency: "EUR" }), c)).toBe(false);
    expect(matchesConstraints(offer({ passengerCount: 2 }), c)).toBe(false);
    expect(matchesConstraints(offer({}, [[seg({ departingAt: "2027-01-21T00:30:00" })]]), c)).toBe(false);
    expect(matchesConstraints(offer({}, [[seg({ origin: "GSO" })]]), c)).toBe(false);
  });

  it("applies nonstop and airline constraints to every segment", () => {
    const connecting = offer({}, [[seg({ destination: "ATL" }), seg({ origin: "ATL", marketingCarrier: "DL" })]]);
    expect(matchesConstraints(connecting, constraints())).toBe(true);
    expect(matchesConstraints(connecting, constraints({ nonstopOnly: true }))).toBe(false);
    expect(matchesConstraints(connecting, constraints({ airline: "AA" }))).toBe(false);
    expect(matchesConstraints(offer(), constraints({ airline: "AA" }))).toBe(true);
  });

  it("requires both slices for a round trip", () => {
    const c = constraints({ returnDate: "2027-01-24" });
    expect(matchesConstraints(offer(), c)).toBe(false);
    const rt = offer({}, [[seg()], [seg({ origin: "MIA", destination: "CLT", departingAt: "2027-01-24T17:00:00", flightNumber: "99" })]]);
    expect(matchesConstraints(rt, c)).toBe(true);
  });

  it("sorts cheapest first, deterministically, and dedupes itineraries", () => {
    const a = offer({ offerId: "a", totalMinor: 30000 });
    const b = offer({ offerId: "b", totalMinor: 20000 }, [[seg({ flightNumber: "9" })]]);
    const sameAsA = offer({ offerId: "c", totalMinor: 35000 });
    const sorted = filterOffers([a, sameAsA, b], constraints());
    expect(sorted.map((o) => o.offerId)).toEqual(["b", "a", "c"]);
    expect(uniqueItineraries(sorted).map((o) => o.offerId)).toEqual(["b", "a"]);
  });
});
