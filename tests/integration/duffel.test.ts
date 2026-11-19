/**
 * Duffel provider against a real Postgres. The HTTP call is replaced by the
 * recorded test-mode fixture; no network is used.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { eq } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { flightSearchCache, priceObservations, watchlistItems, type WatchlistItem } from "@/lib/db/schema";
import { ProviderError } from "@/domain/providers/types";
import { flightSearchKey } from "@/domain/flights/signature";
import type { FlightInput } from "@/domain/validation";
import { itineraryChoices } from "@/server/flights/offers";
import { searchesThisMonth, searchFlights } from "@/server/flights/search";
import { normalizeOfferRequest } from "@/server/providers/duffel/normalize";
import { refreshItem } from "@/server/prices/refresh";
import { createUser, hasTestDb, resetDb } from "./db";

const { duffelCall } = vi.hoisted(() => ({ duffelCall: vi.fn() }));
vi.mock("@/server/providers/duffel/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/providers/duffel/client")>()),
  createOfferRequest: duffelCall,
}));

const fixture = () => JSON.parse(readFileSync(path.join(__dirname, "../fixtures/duffel/offer-request-round-trip.json"), "utf8"));
const NOW = new Date("2026-11-18T12:00:00Z");
const TOKEN = "duffel_test_integration_fake_token";

const meta = { origin: "CLT", destination: "MIA", departureDate: "2027-01-20", returnDate: "2027-01-24", passengers: 1, cabin: "economy" as const, nonstopOnly: false };
const request = { ...meta };
const env = (over: Partial<{ DUFFEL_MONTHLY_SEARCH_BUDGET: number }> = {}) => ({
  DUFFEL_ACCESS_TOKEN: TOKEN,
  DUFFEL_ALLOW_LIVE: false,
  DUFFEL_MONTHLY_SEARCH_BUDGET: 1000,
  mode: "test" as const,
  ...over,
});

async function addFlight(over: Partial<WatchlistItem> = {}, email = `f${Math.random()}@example.com`) {
  const user = await createUser(email);
  const [item] = await getDb()
    .insert(watchlistItems)
    .values({
      userId: user.id,
      category: "flight",
      trackingMode: "cheapest_comparable",
      name: "CLT → MIA round trip",
      provider: "duffel",
      itemSignature: "CLT-MIA|2027-01-20|2027-01-24|PAX=1|CABIN=ECONOMY|MAXSTOPS=ANY|AIRLINE=ANY",
      currency: "USD",
      metadata: meta,
      origin: "test",
      ...over,
    })
    .returning();
  return { user, item };
}

describe.skipIf(!hasTestDb)("Duffel provider (integration)", () => {
  beforeEach(async () => {
    await resetDb();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
    process.env.DUFFEL_ACCESS_TOKEN = TOKEN;
    delete process.env.DUFFEL_ALLOW_LIVE;
    delete process.env.DUFFEL_MONTHLY_SEARCH_BUDGET;
    duffelCall.mockReset();
    duffelCall.mockImplementation(async () => fixture());
  });
  afterEach(() => {
    vi.useRealTimers();
    delete process.env.DUFFEL_ACCESS_TOKEN;
  });
  afterAll(closeDb);

  it("stores a TEST-labelled observation for the cheapest matching offer", async () => {
    const db = getDb();
    const { item } = await addFlight();
    const r = await refreshItem(db, item, "job-1", NOW);
    expect(r).toMatchObject({ ok: true });
    const [obs] = await db.select().from(priceObservations);
    expect(obs).toMatchObject({ priceMinor: 10306, currency: "USD", origin: "test", source: "Duffel (test mode)", priceIncludesTaxes: true });
    expect(obs.sourceExternalId).toMatch(/^off_/);
    expect(obs.itemSignature).toMatch(/^[0-9a-f]{64}$/);
    expect(obs.offerExpiresAt?.toISOString()).toBe("2026-11-19T04:31:33.015Z");
    expect((obs.sourceMetadata as { airline: string }).airline).toBe("British Airways");
    expect(duffelCall).toHaveBeenCalledWith(TOKEN, expect.objectContaining({ origin: "CLT", returnDate: "2027-01-24" }));
  });

  it("exact itinerary no longer offered: records ITINERARY_CHANGED and stores no price", async () => {
    const db = getDb();
    const { item } = await addFlight({ trackingMode: "exact_itinerary", itemSignature: "a".repeat(64) });
    const r = await refreshItem(db, item, "job-1", NOW);
    expect(r).toMatchObject({ ok: false, code: "ITINERARY_CHANGED" });
    expect(await db.select().from(priceObservations)).toHaveLength(0);
    const [after] = await db.select().from(watchlistItems);
    expect(after.lastErrorCode).toBe("ITINERARY_CHANGED");
  });

  it("exact itinerary still offered: stores its price, not the cheapest", async () => {
    const db = getDb();
    const zz = normalizeOfferRequest(fixture()).offers.find((o) => o.ownerIata === "ZZ")!;
    const { item } = await addFlight({ trackingMode: "exact_itinerary", itemSignature: zz.signature });
    expect(await refreshItem(db, item, "job-1", NOW)).toMatchObject({ ok: true });
    const [obs] = await db.select().from(priceObservations);
    expect(obs.priceMinor).toBe(10564);
  });

  it("a failed search stores no observation, but is logged against the budget", async () => {
    const db = getDb();
    duffelCall.mockRejectedValueOnce(new ProviderError("PROVIDER_UNAVAILABLE", "Duffel or the airline is unavailable (HTTP 503)."));
    const { item } = await addFlight();
    const r = await refreshItem(db, item, "job-1", NOW);
    expect(r).toMatchObject({ ok: false, code: "PROVIDER_UNAVAILABLE", retryable: true });
    expect(await db.select().from(priceObservations)).toHaveLength(0);
    const rows = await db.select().from(flightSearchCache);
    expect(rows).toMatchObject([{ ok: false, errorCode: "PROVIDER_UNAVAILABLE", offers: null }]);
    expect(await searchesThisMonth(db, "test", NOW)).toBe(1);
  });

  it("a malformed Duffel response stores no observation", async () => {
    const db = getDb();
    duffelCall.mockResolvedValueOnce({ data: { live_mode: false, offers: [{ id: "off_x", total_amount: "oops" }] } });
    const { item } = await addFlight();
    expect(await refreshItem(db, item, "job-1", NOW)).toMatchObject({ ok: false, code: "INVALID_RESPONSE" });
    expect(await db.select().from(priceObservations)).toHaveLength(0);
  });

  it("identical searches from different users share one Duffel call per window", async () => {
    const db = getDb();
    const a = await addFlight({}, "a@example.com");
    const b = await addFlight({ metadata: { ...meta, airline: "IB" } }, "b@example.com");
    await refreshItem(db, a.item, "job-a", NOW);
    await refreshItem(db, b.item, "job-b", NOW);
    expect(duffelCall).toHaveBeenCalledTimes(1);

    // Cross-user: each user's item gets only its own observation, under its own constraints.
    const obsA = await db.select().from(priceObservations).where(eq(priceObservations.watchlistItemId, a.item.id));
    const obsB = await db.select().from(priceObservations).where(eq(priceObservations.watchlistItemId, b.item.id));
    expect(obsA.map((o) => o.priceMinor)).toEqual([10306]);
    expect(obsB.map((o) => o.priceMinor)).toEqual([10581]);

    // The shared cache holds no user data.
    const [row] = await db.select().from(flightSearchCache);
    expect(Object.keys(row)).not.toContain("userId");
    expect(JSON.stringify(row.offers)).not.toContain(a.user.id);

    // Next window: a new search.
    const later = new Date(NOW.getTime() + 31 * 60_000);
    await searchFlights(db, request, { env: env(), now: later });
    expect(duffelCall).toHaveBeenCalledTimes(2);
  });

  it("stops searching when the monthly budget is used up", async () => {
    const db = getDb();
    await searchFlights(db, request, { env: env({ DUFFEL_MONTHLY_SEARCH_BUDGET: 1 }), now: NOW });
    const other = { ...request, departureDate: "2027-01-21" };
    await expect(searchFlights(db, other, { env: env({ DUFFEL_MONTHLY_SEARCH_BUDGET: 1 }), now: NOW })).rejects.toMatchObject({
      code: "RATE_LIMITED",
      safeMessage: expect.stringContaining("2026-12-01"),
    });
    expect(duffelCall).toHaveBeenCalledTimes(1);
    // A cached search still works when the budget is spent.
    await expect(searchFlights(db, request, { env: env({ DUFFEL_MONTHLY_SEARCH_BUDGET: 1 }), now: NOW })).resolves.toMatchObject({ cached: true });
    // The budget resets with the month.
    expect(await searchesThisMonth(db, "test", new Date("2026-12-01T00:00:00Z"))).toBe(0);
  });

  it("rejects a response whose mode doesn't match the token", async () => {
    const db = getDb();
    const live = fixture();
    live.data.live_mode = true;
    duffelCall.mockResolvedValueOnce(live);
    await expect(searchFlights(db, request, { env: env(), now: NOW })).rejects.toMatchObject({ code: "INVALID_RESPONSE" });
  });

  it("never mixes origins: a live result is refused for a test item", async () => {
    const db = getDb();
    const { item } = await addFlight({ origin: "live" });
    expect(await refreshItem(db, item, "job-1", NOW)).toMatchObject({ ok: false, code: "NOT_CONFIGURED" });
    expect(await db.select().from(priceObservations)).toHaveLength(0);
  });

  it("the itinerary picker only offers server-derived itineraries for the user's own search", async () => {
    const db = getDb();
    const f = { ...meta, airline: undefined, trackingMode: "exact_itinerary" } as FlightInput;
    const { offers } = await itineraryChoices(db, f, { env: env(), now: NOW });
    expect(offers.map((o) => o.ownerIata)).toEqual(["BA", "ZZ", "IB"]);
    // A signature from a different search is not among this search's choices.
    duffelCall.mockImplementationOnce(async () => {
      const g = fixture();
      g.data.offers[0].slices[0].segments[0].marketing_carrier_flight_number = "9999";
      return g;
    });
    const other = await itineraryChoices(db, { ...f, departureDate: "2027-01-20", nonstopOnly: true }, { env: env(), now: NOW });
    const foreign = other.offers.find((o) => o.slices[0].segments[0].flightNumber === "9999")!;
    expect(foreign).toBeDefined();
    expect(offers.some((o) => o.signature === foreign.signature)).toBe(false);
    expect(flightSearchKey({ ...request, nonstopOnly: true })).not.toBe(flightSearchKey(request));
  });
});
