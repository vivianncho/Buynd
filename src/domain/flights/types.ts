/**
 * Provider-independent flight offer shape. Providers (Duffel today) convert
 * their responses into FlightOffer; everything downstream (filtering,
 * signatures, the search cache, the offer picker) reads only this shape.
 * It is JSON-serializable so it can be stored in the shared search cache.
 */
import type { CABINS } from "@/domain/validation";

export type Cabin = (typeof CABINS)[number];

export type FlightSegment = {
  marketingCarrier: string;
  flightNumber: string;
  /** null when the provider does not say who operates the flight. */
  operatingCarrier: string | null;
  origin: string;
  destination: string;
  /** Local airport time as the provider returns it, e.g. 2027-01-20T14:42:00 (no offset). */
  departingAt: string;
  arrivingAt: string;
};

export type FlightSlice = {
  origin: string;
  destination: string;
  segments: FlightSegment[];
};

export type FlightOffer = {
  /** Provider offer id. Temporary; never used as identity. */
  offerId: string;
  /** Integer minor units, > 0. */
  totalMinor: number;
  currency: string;
  baseMinor: number | null;
  taxMinor: number | null;
  /** true only when base + tax adds up to the total; null = unknown. */
  priceIncludesTaxes: boolean | null;
  /** ISO 8601; null when the provider gave none. */
  expiresAt: string | null;
  ownerName: string;
  ownerIata: string | null;
  /** Cabin on every segment, "mixed" if they differ, "unknown" if not given. */
  cabin: Cabin | "mixed" | "unknown";
  /** Checked bags included for the first passenger on every segment (minimum); null = unknown. */
  checkedBags: number | null;
  passengerCount: number;
  slices: FlightSlice[];
  /** Connections across all slices. */
  stops: number;
  /** SHA-256 hex of the canonical itinerary string (see signature.ts). */
  signature: string;
};

/** What a flight search asks the provider for (the shareable part of an item). */
export type FlightSearchRequest = {
  origin: string;
  destination: string;
  departureDate: string;
  returnDate?: string;
  passengers: number;
  cabin: Cabin;
  nonstopOnly: boolean;
};

/** Item constraints applied to offers after the search. */
export type FlightConstraints = FlightSearchRequest & {
  airline?: string;
  currency: string;
};

/** What the exact-itinerary picker shows for one itinerary. Safe to send to the browser. */
export type OfferChoice = {
  signature: string;
  totalMinor: number;
  currency: string;
  includesTaxes: boolean;
  expiresAt: string | null;
  airline: string;
  stops: number;
  checkedBags: number | null;
  slices: { segments: { flight: string; origin: string; destination: string; departingAt: string; arrivingAt: string }[] }[];
};
