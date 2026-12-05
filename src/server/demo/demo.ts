/**
 * Guided demo accounts ("Try the demo" on the landing page).
 *
 * Only available with DEMO_MODE=true. Each visitor gets a fresh, private
 * account (never a shared one), pre-filled with demo items that use the
 * labelled mock provider (origin = demo). Demo accounts are recognised by
 * their reserved email domain and deleted after DEMO_ACCOUNT_TTL_MS, or when
 * the visitor ends the demo. Creation is rate limited per client and in total.
 */
import { and, eq, like, lt, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { rateLimits, users } from "@/lib/db/schema";
import { CABIN_LABEL, flightSearchSignature, type FlightInput } from "@/domain/validation";
import { createBuyListRepository } from "@/server/buy-list/repository";
import { backfillDemoHistory, refreshItem } from "@/server/prices/refresh";

/** Reserved (RFC 2606 .invalid) domain: can never receive email or belong to a real user. */
export const DEMO_EMAIL_DOMAIN = "demo.buynd.invalid";
export const DEMO_ACCOUNT_TTL_MS = 24 * 3_600_000;
export const DEMO_LIMITS = {
  perClientPerHour: 5,
  totalPerHour: 200,
} as const;

export const isDemoEmail = (email: string) => email.toLowerCase().endsWith(`@${DEMO_EMAIL_DOMAIN}`);

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

type DemoFlight = Omit<FlightInput, "departureDate" | "returnDate" | "airline"> & { departInDays: number; returnInDays?: number; airline?: string };
type DemoProduct = { name: string; sku: string; targetPrice?: number };

const DEMO_FLIGHTS: DemoFlight[] = [
  { origin: "CLT", destination: "MIA", departInDays: 40, returnInDays: 44, passengers: 1, cabin: "economy", nonstopOnly: true, trackingMode: "cheapest_comparable" },
  { origin: "JFK", destination: "LAX", departInDays: 75, passengers: 2, cabin: "economy", nonstopOnly: false, trackingMode: "cheapest_comparable" },
  { origin: "SEA", destination: "DEN", departInDays: 21, returnInDays: 25, passengers: 1, cabin: "premium_economy", nonstopOnly: false, trackingMode: "cheapest_comparable" },
];

const DEMO_PRODUCTS: DemoProduct[] = [
  { name: "13-inch laptop (demo)", sku: "9000001", targetPrice: 89900 },
  { name: "Noise-cancelling headphones (demo)", sku: "9000002" },
  { name: "55-inch 4K TV (demo)", sku: "9000003" },
];

/** Creates the demo Buy List for a new demo user. Every item is a labelled demo item. */
export async function seedDemoItems(db: Database, userId: string, now = new Date()): Promise<number> {
  const repo = createBuyListRepository(db);
  const created = [];
  for (const d of DEMO_FLIGHTS) {
    const f: FlightInput = {
      origin: d.origin,
      destination: d.destination,
      departureDate: isoDay(new Date(now.getTime() + d.departInDays * DAY)),
      returnDate: d.returnInDays ? isoDay(new Date(now.getTime() + d.returnInDays * DAY)) : undefined,
      passengers: d.passengers,
      cabin: d.cabin,
      nonstopOnly: d.nonstopOnly,
      airline: d.airline,
      trackingMode: d.trackingMode,
    };
    created.push(
      await repo.create(userId, {
        category: "flight",
        trackingMode: f.trackingMode,
        name: `${f.origin} → ${f.destination}${f.returnDate ? " round trip" : ""}`,
        provider: "mock",
        itemSignature: flightSearchSignature(f),
        currency: "USD",
        metadata: { ...f, cabinLabel: CABIN_LABEL[f.cabin] },
        origin: "demo",
      }),
    );
  }
  for (const p of DEMO_PRODUCTS) {
    created.push(
      await repo.create(userId, {
        category: "electronics",
        trackingMode: "exact_product",
        name: p.name,
        provider: "mock",
        externalId: p.sku,
        itemSignature: `demo:${p.sku}:new`,
        targetPriceMinor: p.targetPrice ?? null,
        currency: "USD",
        metadata: { retailer: "Demo store", sku: p.sku, condition: "new" },
        origin: "demo",
      }),
    );
  }
  for (const item of created) {
    await backfillDemoHistory(db, item, 45, now);
    await refreshItem(db, item, `initial:${item.id}`, now);
  }
  return created.length;
}

/** Deletes demo accounts older than the TTL (cascades to their items). Never touches other users. */
export async function deleteExpiredDemoUsers(db: Database, now = new Date()): Promise<number> {
  const rows = await db
    .delete(users)
    .where(and(like(users.email, `%@${DEMO_EMAIL_DOMAIN}`), lt(users.createdAt, new Date(now.getTime() - DEMO_ACCOUNT_TTL_MS))))
    .returning({ id: users.id });
  return rows.length;
}

/** Deletes one demo account, only if it really is a demo account. */
export async function deleteDemoUser(db: Database, userId: string): Promise<boolean> {
  const rows = await db
    .delete(users)
    .where(and(eq(users.id, userId), like(users.email, `%@${DEMO_EMAIL_DOMAIN}`)))
    .returning({ id: users.id });
  return rows.length === 1;
}

/**
 * Fixed-window counter in the shared rate_limits table (atomic upsert, so it
 * holds across instances and concurrent requests). Returns false when the
 * limit for this window is already used.
 */
export async function takeRateLimitSlot(db: Database, key: string, limit: number, windowMs: number, now = Date.now()): Promise<boolean> {
  const windowStart = now - windowMs;
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, lastRequest: now })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`CASE WHEN ${rateLimits.lastRequest} < ${windowStart} THEN 1 ELSE ${rateLimits.count} + 1 END`,
        lastRequest: sql`CASE WHEN ${rateLimits.lastRequest} < ${windowStart} THEN ${now} ELSE ${rateLimits.lastRequest} END`,
      },
    })
    .returning({ count: rateLimits.count });
  return (row?.count ?? Infinity) <= limit;
}
