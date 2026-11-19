import { readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProviderError } from "@/domain/providers/types";
import type { WatchlistItem } from "@/lib/db/schema";
import { createOfferRequest, mapDuffelError, offerRequestBody } from "@/server/providers/duffel/client";
import { normalizeOfferRequest } from "@/server/providers/duffel/normalize";
import { createDuffelProvider } from "@/server/providers/duffel/provider";

/** Recorded from Duffel test mode on 2026-11-18 (trimmed). CLT⇄MIA, 20–24 Jan 2027, 1 adult, economy. */
export const fixture = () =>
  JSON.parse(readFileSync(path.join(__dirname, "../fixtures/duffel/offer-request-round-trip.json"), "utf8"));

const headers = (h: Record<string, string> = {}) => new Headers(h);

describe("Duffel normalization (recorded fixture)", () => {
  it("normalizes every offer in the recorded response", () => {
    const r = normalizeOfferRequest(fixture());
    expect(r.mode).toBe("test");
    expect(r.skipped).toBe(0);
    expect(r.offers).toHaveLength(3);
    const ba = r.offers.find((o) => o.ownerIata === "BA")!;
    expect(ba).toMatchObject({
      totalMinor: 10306,
      currency: "USD",
      baseMinor: 8734,
      taxMinor: 1572,
      priceIncludesTaxes: true,
      ownerName: "British Airways",
      cabin: "economy",
      checkedBags: 1,
      stops: 0,
      passengerCount: 1,
      expiresAt: "2026-11-19T04:31:33.015Z",
    });
    expect(ba.slices.map((s) => s.segments.map((g) => `${g.marketingCarrier}${g.flightNumber} ${g.origin}-${g.destination} ${g.departingAt}`))).toEqual([
      ["BA0109 CLT-MIA 2027-01-20T14:42:00"],
      ["BA0109 MIA-CLT 2027-01-24T17:48:00"],
    ]);
    expect(ba.signature).toMatch(/^[0-9a-f]{64}$/);
    expect(new Set(r.offers.map((o) => o.signature)).size).toBe(3);
  });

  it("never stores raw fields such as passenger ids or offer conditions", () => {
    const serialized = JSON.stringify(normalizeOfferRequest(fixture()).offers);
    expect(serialized).not.toContain("pas_");
    expect(serialized).not.toContain("penalty");
  });

  it("skips malformed offers but keeps the good ones", () => {
    const f = fixture();
    f.data.offers[0].total_amount = "-5.00";
    delete f.data.offers[1].slices;
    const r = normalizeOfferRequest(f);
    expect(r.offers).toHaveLength(1);
    expect(r.skipped).toBe(2);
  });

  it("rejects a response it cannot read at all", () => {
    expect(() => normalizeOfferRequest({ data: { offers: "nope" } })).toThrow(ProviderError);
    const f = fixture();
    for (const o of f.data.offers) o.total_amount = "abc";
    expect(() => normalizeOfferRequest(f)).toThrow(/could not read/);
  });

  it("does not claim taxes are included when the amounts don't add up or are missing", () => {
    const f = fixture();
    f.data.offers[0].tax_amount = null;
    f.data.offers[1].tax_amount = "1.00";
    const [a, b] = normalizeOfferRequest(f).offers;
    expect(a.priceIncludesTaxes).toBeNull();
    expect(b.priceIncludesTaxes).toBeNull();
  });

  it("reports unknown cabin and bags instead of guessing", () => {
    const f = fixture();
    const segs = f.data.offers[0].slices[0].segments;
    delete segs[0].passengers[0].baggages;
    segs[0].passengers[0].cabin_class = null;
    const o = normalizeOfferRequest(f).offers[0];
    expect(o.checkedBags).toBeNull();
    expect(o.cabin).toBe("unknown");
  });

  it("reads live_mode from Duffel's response", () => {
    const f = fixture();
    f.data.live_mode = true;
    expect(normalizeOfferRequest(f).mode).toBe("live");
  });
});

describe("Duffel request and error mapping", () => {
  it("builds the documented offer request body", () => {
    expect(
      offerRequestBody({ origin: "CLT", destination: "MIA", departureDate: "2027-01-20", returnDate: "2027-01-24", passengers: 2, cabin: "economy", nonstopOnly: true }),
    ).toEqual({
      data: {
        slices: [
          { origin: "CLT", destination: "MIA", departure_date: "2027-01-20" },
          { origin: "MIA", destination: "CLT", departure_date: "2027-01-24" },
        ],
        passengers: [{ type: "adult" }, { type: "adult" }],
        cabin_class: "economy",
        max_connections: 0,
      },
    });
    const ow = offerRequestBody({ origin: "CLT", destination: "MIA", departureDate: "2027-01-20", passengers: 1, cabin: "first", nonstopOnly: false });
    expect(ow.data.slices).toHaveLength(1);
    expect(ow.data).not.toHaveProperty("max_connections");
  });

  const err = (status: number, type = "x", code = "y", h?: Record<string, string>) =>
    mapDuffelError(status, { errors: [{ type, code, message: "secret-looking text duffel_test_abc" }] }, headers(h), new Date("2026-11-19T04:00:00Z"));

  it("maps HTTP statuses to provider error codes", () => {
    expect(err(401, "authentication_error", "access_token_not_found").code).toBe("AUTH_FAILED");
    expect(err(403, "authentication_error", "insufficient_permissions").code).toBe("AUTH_FAILED");
    expect(err(400, "validation_error", "invalid").code).toBe("INVALID_INPUT");
    expect(err(422, "validation_error", "invalid").code).toBe("INVALID_INPUT");
    expect(err(404).code).toBe("NOT_FOUND");
    expect(err(500).code).toBe("PROVIDER_UNAVAILABLE");
    expect(err(502, "airline_error", "airline_internal").code).toBe("PROVIDER_UNAVAILABLE");
    expect(err(503).code).toBe("PROVIDER_UNAVAILABLE");
    expect(err(418).code).toBe("INVALID_RESPONSE");
  });

  it("treats auth failures as permanent and outages as retryable", () => {
    expect(err(401).retryable).toBe(false);
    expect(err(503).retryable).toBe(true);
    expect(err(429).retryable).toBe(true);
  });

  it("honours ratelimit-reset (an HTTP date) on 429", () => {
    const e = err(429, "rate_limit_error", "rate_limit_exceeded", { "ratelimit-reset": "Thu, 19 Nov 2026 04:02:00 GMT" });
    expect(e.code).toBe("RATE_LIMITED");
    expect(e.retryAfterSeconds).toBe(120);
    expect(err(429).retryAfterSeconds).toBe(60);
  });

  it("never copies Duffel's message (or anything token-like) into the safe message", () => {
    const e = err(401, "authentication_error", "access_token_not_found");
    expect(e.safeMessage).toContain("authentication_error/access_token_not_found");
    expect(e.safeMessage).not.toContain("duffel_test_");
    expect(mapDuffelError(400, { errors: [{ type: "duffel_test_abc DROP", code: 5 }] }, headers()).safeMessage).toContain("unknown/unknown");
  });
});

describe("Duffel client", () => {
  afterEach(() => vi.unstubAllGlobals());
  const req = { origin: "CLT", destination: "MIA", departureDate: "2027-01-20", passengers: 1, cabin: "economy" as const, nonstopOnly: false };

  it("sends the documented headers and returns the body", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(fixture()), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const body = await createOfferRequest("duffel_test_token", req);
    expect(normalizeOfferRequest(body).offers).toHaveLength(3);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.duffel.com/air/offer_requests?return_offers=true&supplier_timeout=15000");
    expect(init.method).toBe("POST");
    expect(init.headers).toMatchObject({ Authorization: "Bearer duffel_test_token", "Duffel-Version": "v2" });
  });

  it("maps network failures and timeouts to PROVIDER_UNAVAILABLE", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(Object.assign(new Error("t"), { name: "TimeoutError" }))));
    await expect(createOfferRequest("duffel_test_token", req)).rejects.toMatchObject({ code: "PROVIDER_UNAVAILABLE" });
  });

  it("maps a non-JSON success body to INVALID_RESPONSE", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<html>", { status: 200 })));
    await expect(createOfferRequest("duffel_test_token", req)).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });
});

describe("DuffelFlightProvider", () => {
  const now = () => new Date("2026-11-18T12:00:00Z");
  const offers = () => normalizeOfferRequest(fixture()).offers;
  const search = vi.fn(async () => ({ mode: "test" as const, offers: offers(), searchedAt: now() }));
  const item = (over: Partial<WatchlistItem> = {}) =>
    ({
      id: "i1",
      category: "flight",
      provider: "duffel",
      trackingMode: "cheapest_comparable",
      currency: "USD",
      itemSignature: "CLT-MIA|…",
      origin: "test",
      metadata: { origin: "CLT", destination: "MIA", departureDate: "2027-01-20", returnDate: "2027-01-24", passengers: 1, cabin: "economy", nonstopOnly: false },
      ...over,
    }) as WatchlistItem;

  it("cheapest comparable: stores the cheapest matching offer, labelled test", async () => {
    const p = createDuffelProvider(search, now);
    const o = await p.getCurrentPrice(item());
    expect(o).toMatchObject({ priceMinor: 10306, currency: "USD", origin: "test", source: "Duffel (test mode)", priceIncludesTaxes: true });
    expect(o.metadata).toMatchObject({ airline: "British Airways", stops: 0 });
    expect(o.itemSignature).toBe(offers().find((x) => x.ownerIata === "BA")!.signature);
    expect(o.expiresAt?.toISOString()).toBe("2026-11-19T04:31:33.015Z");
  });

  it("applies the airline constraint before choosing", async () => {
    const o = await createDuffelProvider(search, now).getCurrentPrice(item({ metadata: { ...item().metadata as object, airline: "IB" } }));
    expect(o.priceMinor).toBe(10581);
  });

  it("exact itinerary: prices only the saved itinerary", async () => {
    const zz = offers().find((x) => x.ownerIata === "ZZ")!;
    const o = await createDuffelProvider(search, now).getCurrentPrice(item({ trackingMode: "exact_itinerary", itemSignature: zz.signature }));
    expect(o.priceMinor).toBe(10564);
    expect(o.itemSignature).toBe(zz.signature);
  });

  it("exact itinerary missing: ITINERARY_CHANGED, never a substitute price", async () => {
    const p = createDuffelProvider(search, now);
    await expect(p.getCurrentPrice(item({ trackingMode: "exact_itinerary", itemSignature: "f".repeat(64) }))).rejects.toMatchObject({ code: "ITINERARY_CHANGED" });
  });

  it("no matching offer: NO_MATCHING_OFFER", async () => {
    const p = createDuffelProvider(search, now);
    await expect(p.getCurrentPrice(item({ metadata: { ...item().metadata as object, cabin: "first" } }))).rejects.toMatchObject({ code: "NO_MATCHING_OFFER" });
  });

  it("refuses departures in the past and incomplete metadata", async () => {
    const p = createDuffelProvider(search, () => new Date("2027-02-01T00:00:00Z"));
    await expect(p.getCurrentPrice(item())).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(createDuffelProvider(search, now).getCurrentPrice(item({ metadata: {} }))).rejects.toMatchObject({ code: "INVALID_INPUT" });
  });
});
