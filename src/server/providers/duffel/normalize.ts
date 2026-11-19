/**
 * Converts a Duffel offer-request response into FlightOffer[]. This is the
 * only code that knows Duffel's response shape. Only the fields Buynd needs
 * are read; nothing raw leaves this folder.
 *
 * Individual malformed offers are skipped. If the response itself is
 * malformed, or every offer is, INVALID_RESPONSE is thrown and nothing is stored.
 */
import { z } from "zod";
import { parseDecimalToMinor } from "@/domain/money";
import { ProviderError } from "@/domain/providers/types";
import { itinerarySignature } from "@/domain/flights/signature";
import type { Cabin, FlightOffer } from "@/domain/flights/types";
import { CABINS } from "@/domain/validation";

const code = z.string().regex(/^[A-Z0-9]{2,3}$/);
const carrier = z.object({ iata_code: code });
const airport = z.object({ iata_code: z.string().regex(/^[A-Z]{3}$/) });
const localTime = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/);
const money = z.string();

const segmentSchema = z.object({
  marketing_carrier: carrier,
  marketing_carrier_flight_number: z.string().regex(/^[A-Z0-9]{1,5}$/),
  operating_carrier: z.object({ iata_code: code.nullable().optional() }).nullable().optional(),
  origin: airport,
  destination: airport,
  departing_at: localTime,
  arriving_at: localTime,
  passengers: z
    .array(
      z.object({
        cabin_class: z.string().nullable().optional(),
        baggages: z.array(z.object({ type: z.string(), quantity: z.number().int().min(0) })).nullable().optional(),
      }),
    )
    .optional(),
});

const offerSchema = z.object({
  id: z.string().min(1).max(100),
  total_amount: money,
  total_currency: z.string().regex(/^[A-Z]{3}$/),
  base_amount: money.nullable().optional(),
  base_currency: z.string().nullable().optional(),
  tax_amount: money.nullable().optional(),
  tax_currency: z.string().nullable().optional(),
  expires_at: z.string().nullable().optional(),
  owner: z.object({ name: z.string().max(120), iata_code: z.string().nullable().optional() }),
  passengers: z.array(z.unknown()).min(1),
  slices: z.array(z.object({ origin: airport, destination: airport, segments: z.array(segmentSchema).min(1) })).min(1),
});

const responseSchema = z.object({
  data: z.object({ live_mode: z.boolean(), offers: z.array(z.unknown()) }),
});

const isCabin = (v: unknown): v is Cabin => typeof v === "string" && (CABINS as readonly string[]).includes(v);

function offerCabin(segments: z.infer<typeof segmentSchema>[]): FlightOffer["cabin"] {
  const cabins = segments.map((s) => s.passengers?.[0]?.cabin_class);
  if (cabins.some((c) => !isCabin(c))) return "unknown";
  return cabins.every((c) => c === cabins[0]) ? (cabins[0] as Cabin) : "mixed";
}

/** Checked bags included on every segment for the first passenger; null if any segment doesn't say. */
function checkedBags(segments: z.infer<typeof segmentSchema>[]): number | null {
  let min: number | null = null;
  for (const s of segments) {
    const bags = s.passengers?.[0]?.baggages;
    if (!bags) return null;
    const n = bags.filter((b) => b.type === "checked").reduce((sum, b) => sum + b.quantity, 0);
    min = min === null ? n : Math.min(min, n);
  }
  return min;
}

function normalizeOffer(raw: unknown): FlightOffer | null {
  const p = offerSchema.safeParse(raw);
  if (!p.success) return null;
  const o = p.data;
  const currency = o.total_currency;
  const totalMinor = parseDecimalToMinor(o.total_amount, currency);
  if (totalMinor === null || totalMinor <= 0) return null;
  const baseMinor = o.base_amount && o.base_currency === currency ? parseDecimalToMinor(o.base_amount, currency) : null;
  const taxMinor = o.tax_amount && o.tax_currency === currency ? parseDecimalToMinor(o.tax_amount, currency) : null;
  const slices = o.slices.map((s) => ({
    origin: s.origin.iata_code,
    destination: s.destination.iata_code,
    segments: s.segments.map((g) => ({
      marketingCarrier: g.marketing_carrier.iata_code,
      flightNumber: g.marketing_carrier_flight_number,
      operatingCarrier: g.operating_carrier?.iata_code ?? null,
      origin: g.origin.iata_code,
      destination: g.destination.iata_code,
      departingAt: g.departing_at,
      arrivingAt: g.arriving_at,
    })),
  }));
  const allSegments = o.slices.flatMap((s) => s.segments);
  const shape = {
    slices,
    cabin: offerCabin(allSegments),
    stops: o.slices.reduce((n, s) => n + s.segments.length - 1, 0),
    checkedBags: checkedBags(allSegments),
  };
  const expires = o.expires_at ? Date.parse(o.expires_at) : NaN;
  return {
    offerId: o.id,
    totalMinor,
    currency,
    baseMinor,
    taxMinor,
    priceIncludesTaxes: baseMinor !== null && taxMinor !== null && baseMinor + taxMinor === totalMinor ? true : null,
    expiresAt: Number.isFinite(expires) ? new Date(expires).toISOString() : null,
    ownerName: o.owner.name,
    ownerIata: o.owner.iata_code ?? null,
    passengerCount: o.passengers.length,
    ...shape,
    signature: itinerarySignature(shape),
  };
}

export type NormalizedSearch = { mode: "test" | "live"; offers: FlightOffer[]; skipped: number };

export function normalizeOfferRequest(body: unknown): NormalizedSearch {
  const r = responseSchema.safeParse(body);
  if (!r.success) throw new ProviderError("INVALID_RESPONSE", "Duffel returned an unexpected search response.");
  const offers: FlightOffer[] = [];
  for (const raw of r.data.data.offers) {
    const o = normalizeOffer(raw);
    if (o) offers.push(o);
  }
  const skipped = r.data.data.offers.length - offers.length;
  if (r.data.data.offers.length > 0 && offers.length === 0)
    throw new ProviderError("INVALID_RESPONSE", "Duffel returned offers Buynd could not read; nothing was stored.");
  return { mode: r.data.data.live_mode ? "live" : "test", offers, skipped };
}
