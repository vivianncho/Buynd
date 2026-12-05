import { eq, inArray } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { buyScores, priceObservations, users, watchlistItems } from "@/lib/db/schema";
import { createBuyListRepository } from "@/server/buy-list/repository";
import {
  DEMO_ACCOUNT_TTL_MS,
  DEMO_EMAIL_DOMAIN,
  deleteDemoUser,
  deleteExpiredDemoUsers,
  isDemoEmail,
  seedDemoItems,
  takeRateLimitSlot,
} from "@/server/demo/demo";
import { createUser, hasTestDb, resetDb } from "./db";

const demoEmail = () => `demo-${Math.random().toString(36).slice(2)}@${DEMO_EMAIL_DOMAIN}`;

describe.skipIf(!hasTestDb)("guided demo accounts", () => {
  beforeEach(async () => {
    await resetDb();
    process.env.DEMO_MODE = "true";
  });
  afterAll(closeDb);

  it("recognises only the reserved demo domain", () => {
    expect(isDemoEmail(`x@${DEMO_EMAIL_DOMAIN}`)).toBe(true);
    expect(isDemoEmail(`X@DEMO.BUYND.INVALID`)).toBe(true);
    expect(isDemoEmail("x@example.com")).toBe(false);
    expect(isDemoEmail(`x@evil-${DEMO_EMAIL_DOMAIN}.com`)).toBe(false);
  });

  it("seeds a labelled demo Buy List with history and scores, for that user only", async () => {
    const db = getDb();
    const demo = await createUser(demoEmail());
    const other = await createUser("someone@example.com");
    expect(await seedDemoItems(db, demo.id)).toBe(6);

    const repo = createBuyListRepository(db);
    const items = await repo.list(demo.id);
    expect(items).toHaveLength(6);
    expect(new Set(items.map((i) => i.category))).toEqual(new Set(["flight", "electronics"]));
    for (const i of items) expect(i).toMatchObject({ origin: "demo", provider: "mock", active: true });

    const ids = items.map((i) => i.id);
    const obs = await db.select().from(priceObservations).where(inArray(priceObservations.watchlistItemId, ids));
    expect(obs.length).toBeGreaterThan(6 * 80); // ~45 days at 12 h + the current check
    expect(obs.every((o) => o.origin === "demo")).toBe(true);
    const scores = await db.select().from(buyScores).where(inArray(buyScores.watchlistItemId, ids));
    expect(scores).toHaveLength(6);

    // Cross-user: nothing was created for, or is visible to, anyone else.
    expect(await repo.list(other.id)).toHaveLength(0);
    for (const id of ids) expect(await repo.get(other.id, id)).toBeNull();
  });

  it("expires only demo accounts older than the TTL, never real users", async () => {
    const db = getDb();
    const old = new Date(Date.now() - DEMO_ACCOUNT_TTL_MS - 60_000);
    const oldDemo = await createUser(demoEmail());
    const freshDemo = await createUser(demoEmail());
    const oldReal = await createUser("real@example.com");
    await db.update(users).set({ createdAt: old }).where(inArray(users.id, [oldDemo.id, oldReal.id]));
    await seedDemoItems(db, oldDemo.id);

    expect(await deleteExpiredDemoUsers(db)).toBe(1);
    const left = (await db.select({ id: users.id }).from(users)).map((u) => u.id).sort();
    expect(left).toEqual([freshDemo.id, oldReal.id].sort());
    // Their items went with them.
    expect(await db.select().from(watchlistItems).where(eq(watchlistItems.userId, oldDemo.id))).toHaveLength(0);
  });

  it("ending a demo deletes that demo account but refuses to delete a real one", async () => {
    const db = getDb();
    const demo = await createUser(demoEmail());
    const real = await createUser("keep@example.com");
    expect(await deleteDemoUser(db, real.id)).toBe(false);
    expect(await deleteDemoUser(db, demo.id)).toBe(true);
    expect((await db.select({ id: users.id }).from(users)).map((u) => u.id)).toEqual([real.id]);
  });

  it("rate limits demo creation per window", async () => {
    const db = getDb();
    const t0 = 1_800_000_000_000;
    const results = [];
    for (let i = 0; i < 6; i++) results.push(await takeRateLimitSlot(db, "demo-start:1.2.3.4", 5, 3_600_000, t0 + i));
    expect(results).toEqual([true, true, true, true, true, false]);
    expect(await takeRateLimitSlot(db, "demo-start:5.6.7.8", 5, 3_600_000, t0)).toBe(true);
    // A new window starts over.
    expect(await takeRateLimitSlot(db, "demo-start:1.2.3.4", 5, 3_600_000, t0 + 3_600_001)).toBe(true);
  });
});
