/**
 * Shared flight search with a cache and a monthly search budget.
 *
 * - Identical searches (same search key and mode) within one cache window
 *   reuse one stored result for every user, so N users tracking the same
 *   trip cost one provider search per window.
 * - Every provider call (successful or not) is logged as a row, and the
 *   rows for the current UTC month are counted against
 *   DUFFEL_MONTHLY_SEARCH_BUDGET before a new call is made.
 * - Stored offers are normalized FlightOffer[] (no raw payloads, no user ids).
 */
import { and, eq, gte, lt, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { flightSearchCache } from "@/lib/db/schema";
import { duffelEnv, EnvError, type DuffelEnv } from "@/lib/env";
import { scheduleConfig } from "@/config/schedule";
import { ProviderError } from "@/domain/providers/types";
import { flightSearchKey } from "@/domain/flights/signature";
import type { FlightOffer, FlightSearchRequest } from "@/domain/flights/types";
import { createOfferRequest, type DuffelSearchFn } from "@/server/providers/duffel/client";
import { normalizeOfferRequest } from "@/server/providers/duffel/normalize";

const PROVIDER = "duffel";
const RETENTION_MS = 40 * 86_400_000;

export type SearchResult = { mode: "test" | "live"; offers: FlightOffer[]; cached: boolean; searchedAt: Date };

export type SearchDeps = { env?: DuffelEnv; client?: DuffelSearchFn; now?: Date };

const monthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
const nextMonthStart = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));

function loadEnv(deps: SearchDeps): DuffelEnv {
  if (deps.env) return deps.env;
  try {
    return duffelEnv();
  } catch (err) {
    if (err instanceof EnvError) {
      // Variable names and problems only; never values.
      console.error(err.message);
      throw new ProviderError("NOT_CONFIGURED", "Duffel is not configured correctly in this deployment.");
    }
    throw err;
  }
}

/** Searches used this UTC month in the given mode. */
export async function searchesThisMonth(db: Database, mode: "test" | "live", now = new Date()): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(flightSearchCache)
    .where(and(eq(flightSearchCache.provider, PROVIDER), eq(flightSearchCache.mode, mode), gte(flightSearchCache.searchedAt, monthStart(now))));
  return row?.n ?? 0;
}

export async function searchFlights(db: Database, request: FlightSearchRequest, deps: SearchDeps = {}): Promise<SearchResult> {
  const env = loadEnv(deps);
  const client = deps.client ?? createOfferRequest;
  const now = deps.now ?? new Date();
  const searchKey = flightSearchKey(request);
  const windowMs = scheduleConfig.flight.searchCacheMs;
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);

  const cachedRow = async () => {
    const [row] = await db
      .select()
      .from(flightSearchCache)
      .where(
        and(
          eq(flightSearchCache.provider, PROVIDER),
          eq(flightSearchCache.searchKey, searchKey),
          eq(flightSearchCache.mode, env.mode),
          eq(flightSearchCache.windowStart, windowStart),
          eq(flightSearchCache.ok, true),
        ),
      )
      .limit(1);
    return row;
  };

  const hit = await cachedRow();
  if (hit) return { mode: env.mode, offers: (hit.offers ?? []) as FlightOffer[], cached: true, searchedAt: hit.searchedAt };

  const used = await searchesThisMonth(db, env.mode, now);
  if (used >= env.DUFFEL_MONTHLY_SEARCH_BUDGET) {
    const resume = nextMonthStart(now);
    throw new ProviderError(
      "RATE_LIMITED",
      `This month's flight search budget is used up; checks resume on ${resume.toISOString().slice(0, 10)}.`,
      Math.ceil((resume.getTime() - now.getTime()) / 1000),
    );
  }

  const log = { provider: PROVIDER, searchKey, mode: env.mode, windowStart, searchedAt: now };
  let offers: FlightOffer[];
  try {
    const normalized = normalizeOfferRequest(await client(env.DUFFEL_ACCESS_TOKEN, request));
    if (normalized.mode !== env.mode)
      throw new ProviderError("INVALID_RESPONSE", `Duffel answered in ${normalized.mode} mode, but the token is a ${env.mode} token.`);
    offers = normalized.offers;
  } catch (err) {
    const code = err instanceof ProviderError ? err.code : "PROVIDER_UNAVAILABLE";
    await db.insert(flightSearchCache).values({ ...log, ok: false, errorCode: code, offers: null, offerCount: 0 });
    throw err;
  }

  const [inserted] = await db
    .insert(flightSearchCache)
    .values({ ...log, ok: true, offers, offerCount: offers.length })
    .onConflictDoNothing()
    .returning({ id: flightSearchCache.id });
  // Keep the log only as long as the budget and recent caching need it.
  await db.delete(flightSearchCache).where(lt(flightSearchCache.searchedAt, new Date(now.getTime() - RETENTION_MS)));

  if (!inserted) {
    // A concurrent search for the same key and window stored its result first;
    // use that one so everyone in this window sees the same offers.
    const winner = await cachedRow();
    if (winner) return { mode: env.mode, offers: (winner.offers ?? []) as FlightOffer[], cached: true, searchedAt: winner.searchedAt };
  }
  return { mode: env.mode, offers, cached: false, searchedAt: now };
}
