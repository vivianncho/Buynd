/**
 * Itinerary signature (docs/MVP_REQUIREMENTS.md §7). Deterministic and
 * provider-independent, so two offers for the same flights compare equal
 * even though their provider offer ids differ. Format, one line per segment
 * (slices in order), then a summary line:
 *
 *   <slice>:<marketing carrier>-<flight no>/<operating carrier>|<orig>-<dest>|<local departure>
 *   CABIN=<cabin>|STOPS=<n>|BAGS=<checked bag count or UNKNOWN>
 *
 * The stored item_signature is the SHA-256 hex of this string.
 */
import { createHash } from "node:crypto";
import type { FlightOffer, FlightSearchRequest, FlightSlice } from "./types";

/** "0109" and "109" are the same flight number. */
const flightNo = (n: string) => n.trim().replace(/^0+(?=\d)/, "").toUpperCase();

/** Minute precision; providers sometimes vary seconds/fraction formatting. */
const localMinute = (iso: string) => iso.trim().slice(0, 16);

export function canonicalItinerary(o: Pick<FlightOffer, "slices" | "cabin" | "stops" | "checkedBags">): string {
  const lines = o.slices.flatMap((slice: FlightSlice, i) =>
    slice.segments.map(
      (s) =>
        `${i}:${s.marketingCarrier.toUpperCase()}-${flightNo(s.flightNumber)}/${(s.operatingCarrier ?? "UNKNOWN").toUpperCase()}` +
        `|${s.origin.toUpperCase()}-${s.destination.toUpperCase()}|${localMinute(s.departingAt)}`,
    ),
  );
  lines.push(`CABIN=${o.cabin.toUpperCase()}|STOPS=${o.stops}|BAGS=${o.checkedBags ?? "UNKNOWN"}`);
  return lines.join("\n");
}

export const sha256Hex = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");

export function itinerarySignature(o: Pick<FlightOffer, "slices" | "cabin" | "stops" | "checkedBags">): string {
  return sha256Hex(canonicalItinerary(o));
}

export const isItinerarySignature = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);

/**
 * Key for the shared search cache: exactly what is sent to the provider.
 * The airline filter is applied after the search, so items that differ only
 * by airline share one search.
 */
export function flightSearchKey(r: FlightSearchRequest): string {
  return [
    `${r.origin}-${r.destination}`,
    r.departureDate,
    r.returnDate ?? "OW",
    `PAX=${r.passengers}`,
    `CABIN=${r.cabin.toUpperCase()}`,
    `MAXCONN=${r.nonstopOnly ? 0 : "DEFAULT"}`,
  ].join("|");
}
