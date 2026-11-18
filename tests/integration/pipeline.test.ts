import { eq } from "drizzle-orm";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { buyScores, priceJobs, priceObservations, watchlistItems } from "@/lib/db/schema";
import { backfillDemoHistory, refreshItem } from "@/server/prices/refresh";
import { claimJobs, enqueueDueJobs, runWorker } from "@/server/jobs/worker";
import { createUser, hasTestDb, resetDb } from "./db";

async function addItem(provider: "mock" | "bestbuy") {
  const user = await createUser(`p${Math.random()}@example.com`);
  const [item] = await getDb()
    .insert(watchlistItems)
    .values({
      userId: user.id,
      category: "electronics",
      trackingMode: "exact_product",
      name: "Laptop",
      provider,
      externalId: "6565837",
      itemSignature: "bestbuy:6565837:new",
      origin: provider === "mock" ? "demo" : "live",
    })
    .returning();
  return item;
}

describe.skipIf(!hasTestDb)("price pipeline", () => {
  beforeEach(async () => {
    await resetDb();
    process.env.DEMO_MODE = "true";
  });
  afterAll(closeDb);

  it("stores a demo observation, a score, and schedules the next check", async () => {
    const db = getDb();
    const item = await addItem("mock");
    const r = await refreshItem(db, item, "k1");
    expect(r.ok).toBe(true);
    const obs = await db.select().from(priceObservations);
    expect(obs).toHaveLength(1);
    expect(obs[0].origin).toBe("demo");
    const [score] = await db.select().from(buyScores);
    expect(score.recommendation).toBe("INSUFFICIENT_DATA");
    const [after] = await db.select().from(watchlistItems);
    expect(after.nextCheckAt!.getTime()).toBeGreaterThan(Date.now());
  });

  it("is idempotent for the same dedupe key", async () => {
    const db = getDb();
    const item = await addItem("mock");
    await refreshItem(db, item, "same");
    const r = await refreshItem(db, item, "same");
    expect(r).toMatchObject({ ok: true, duplicate: true });
    expect(await db.select().from(priceObservations)).toHaveLength(1);
  });

  it("an unconnected provider records the failure and stores no price", async () => {
    const db = getDb();
    const item = await addItem("bestbuy");
    const r = await refreshItem(db, item, "k");
    expect(r).toMatchObject({ ok: false, code: "NOT_CONFIGURED", retryable: false });
    expect(await db.select().from(priceObservations)).toHaveLength(0);
    const [after] = await db.select().from(watchlistItems);
    expect(after.lastErrorCode).toBe("NOT_CONFIGURED");
  });

  it("backfill refuses live items and builds history for demo items", async () => {
    const db = getDb();
    await expect(backfillDemoHistory(db, await addItem("bestbuy"))).rejects.toThrow();
    const demo = await addItem("mock");
    await backfillDemoHistory(db, demo, 10);
    const n = (await db.select().from(priceObservations).where(eq(priceObservations.watchlistItemId, demo.id))).length;
    expect(n).toBeGreaterThanOrEqual(19);
    expect((await db.select().from(priceObservations)).every((o) => o.origin === "demo")).toBe(true);
  });
});

describe.skipIf(!hasTestDb)("worker", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("enqueues at most one open job per item", async () => {
    const db = getDb();
    await addItem("mock");
    expect(await enqueueDueJobs(db)).toBe(1);
    expect(await enqueueDueJobs(db)).toBe(0);
  });

  it("two concurrent claimers never take the same job", async () => {
    const db = getDb();
    for (let i = 0; i < 6; i++) await addItem("mock");
    await enqueueDueJobs(db);
    const [a, b] = await Promise.all([claimJobs(db, 4), claimJobs(db, 4)]);
    const ids = [...a, ...b].map((j) => j.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(6);
  });

  it("completes successful jobs and fails permanent errors without retrying", async () => {
    process.env.DEMO_MODE = "true";
    const db = getDb();
    await addItem("mock");
    await addItem("bestbuy");
    const s = await runWorker(db);
    expect(s).toMatchObject({ enqueued: 2, claimed: 2, completed: 1, failed: 1, retried: 0 });
    const jobs = await db.select().from(priceJobs);
    expect(jobs.map((j) => j.status).sort()).toEqual(["completed", "failed"]);
    // Nothing is due again immediately.
    expect((await runWorker(db)).enqueued).toBe(0);
  });
});
