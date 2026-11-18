import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { priceJobs, priceObservations, watchlistItems } from "@/lib/db/schema";
import { createUser, hasTestDb, resetDb } from "./db";

async function setup() {
  const db = getDb();
  const user = await createUser("c@example.com");
  const [item] = await db
    .insert(watchlistItems)
    .values({
      userId: user.id,
      category: "electronics",
      trackingMode: "exact_product",
      name: "x",
      provider: "mock",
      itemSignature: "mock:1:new",
      origin: "demo",
    })
    .returning();
  return { db, user, item };
}

const obs = (itemId: string, dedupeKey: string, priceMinor = 1000) => ({
  watchlistItemId: itemId,
  priceMinor,
  currency: "USD",
  source: "Mock",
  itemSignature: "mock:1:new",
  origin: "demo" as const,
  dedupeKey,
  observedAt: new Date(),
});

/** Drizzle wraps driver errors; the Postgres error is the cause. */
async function pgError(p: Promise<unknown>) {
  try {
    await p;
  } catch (e) {
    return ((e as { cause?: { code?: string } }).cause ?? e) as { code?: string };
  }
  throw new Error("expected query to fail");
}

describe.skipIf(!hasTestDb)("schema integrity constraints", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("rejects duplicate observations for the same idempotency key", async () => {
    const { db, item } = await setup();
    await db.insert(priceObservations).values(obs(item.id, "job-1"));
    expect((await pgError(db.insert(priceObservations).values(obs(item.id, "job-1")))).code).toBe("23505");
    await db.insert(priceObservations).values(obs(item.id, "job-2"));
  });

  it("rejects zero and negative prices", async () => {
    const { db, item } = await setup();
    expect((await pgError(db.insert(priceObservations).values(obs(item.id, "a", 0)))).code).toBe("23514");
    expect((await pgError(db.insert(priceObservations).values(obs(item.id, "b", -5)))).code).toBe("23514");
  });

  it("allows only one open price job per item", async () => {
    const { db, item } = await setup();
    const job = { watchlistItemId: item.id, provider: "mock", scheduledFor: new Date() };
    await db.insert(priceJobs).values(job);
    expect((await pgError(db.insert(priceJobs).values(job))).code).toBe("23505");
    // Completed jobs do not block new ones.
    await db.update(priceJobs).set({ status: "completed" });
    await db.insert(priceJobs).values(job);
  });

  it("deleting a user cascades to their items and observations", async () => {
    const { db, user, item } = await setup();
    await db.insert(priceObservations).values(obs(item.id, "k"));
    const { users } = await import("@/lib/db/schema");
    const { eq } = await import("drizzle-orm");
    await db.delete(users).where(eq(users.id, user.id));
    expect(await db.select().from(priceObservations)).toHaveLength(0);
  });
});
