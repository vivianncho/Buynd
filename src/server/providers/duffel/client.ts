/**
 * Duffel HTTP client: one call, POST /air/offer_requests (an offer search).
 * Verified against Duffel's docs on 2026-11-18 (PROJECT_STATUS.md). Server
 * only. The access token is sent in the Authorization header and never
 * appears in logs, errors or stored data.
 */
import { ProviderError } from "@/domain/providers/types";
import type { FlightSearchRequest } from "@/domain/flights/types";

export const DUFFEL_BASE_URL = "https://api.duffel.com";
export const DUFFEL_VERSION = "v2";
/** Duffel waits this long for airlines (documented range 2–60 s). */
const SUPPLIER_TIMEOUT_MS = 15_000;
/** Our own limit for the whole HTTP call. */
const REQUEST_TIMEOUT_MS = 30_000;

export function offerRequestBody(r: FlightSearchRequest) {
  const slices = [{ origin: r.origin, destination: r.destination, departure_date: r.departureDate }];
  if (r.returnDate) slices.push({ origin: r.destination, destination: r.origin, departure_date: r.returnDate });
  return {
    data: {
      slices,
      passengers: Array.from({ length: r.passengers }, () => ({ type: "adult" })),
      cabin_class: r.cabin,
      // Omitted = Duffel's default (1 connection). 0 = direct flights only.
      ...(r.nonstopOnly ? { max_connections: 0 } : {}),
    },
  };
}

type DuffelErrorBody = { errors?: { type?: unknown; code?: unknown }[] };

const safeToken = (v: unknown) => (typeof v === "string" && /^[a-z0-9_]{1,64}$/.test(v) ? v : "unknown");

/**
 * Maps a non-2xx Duffel response to a ProviderError. Messages contain only
 * Duffel's error type/code (never the token, the request or the payload).
 */
export function mapDuffelError(status: number, body: unknown, headers: Pick<Headers, "get">, now = new Date()): ProviderError {
  const first = (body as DuffelErrorBody | null)?.errors?.[0];
  const code = `${safeToken(first?.type)}/${safeToken(first?.code)}`;
  if (status === 401) return new ProviderError("AUTH_FAILED", `Duffel rejected the access token (${code}).`);
  if (status === 403) return new ProviderError("AUTH_FAILED", `The Duffel access token is not allowed to search (${code}).`);
  if (status === 429) {
    // ratelimit-reset is an HTTP date ("RFC 2616 compliant human readable format").
    const reset = Date.parse(headers.get("ratelimit-reset") ?? "");
    const seconds = Number.isFinite(reset) ? Math.max(1, Math.ceil((reset - now.getTime()) / 1000)) : 60;
    return new ProviderError("RATE_LIMITED", "Duffel rate limit reached; the search will be retried later.", seconds);
  }
  if (status === 400 || status === 422) return new ProviderError("INVALID_INPUT", `Duffel rejected the search (${code}).`);
  if (status === 404) return new ProviderError("NOT_FOUND", `Duffel could not find the requested resource (${code}).`);
  // Searches are read-only, so retrying a 5xx is safe (Duffel's "do not retry" guidance is for orders).
  if (status >= 500) return new ProviderError("PROVIDER_UNAVAILABLE", `Duffel or the airline is unavailable (HTTP ${status}).`);
  return new ProviderError("INVALID_RESPONSE", `Unexpected Duffel response (HTTP ${status}).`);
}

export type DuffelSearchFn = (token: string, request: FlightSearchRequest) => Promise<unknown>;

/** Returns the parsed JSON body of a successful search. Throws ProviderError otherwise. */
export const createOfferRequest: DuffelSearchFn = async (token, request) => {
  let res: Response;
  try {
    res = await fetch(`${DUFFEL_BASE_URL}/air/offer_requests?return_offers=true&supplier_timeout=${SUPPLIER_TIMEOUT_MS}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Duffel-Version": DUFFEL_VERSION,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(offerRequestBody(request)),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      cache: "no-store",
    });
  } catch (err) {
    const timeout = (err as Error)?.name === "TimeoutError" || (err as Error)?.name === "AbortError";
    throw new ProviderError("PROVIDER_UNAVAILABLE", timeout ? "Duffel did not respond in time." : "Could not reach Duffel.");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    if (res.ok) throw new ProviderError("INVALID_RESPONSE", "Duffel returned a response that is not valid JSON.");
  }
  if (!res.ok) throw mapDuffelError(res.status, body, res.headers);
  return body;
};
