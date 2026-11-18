import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { closeDb, getDb } from "@/lib/db";
import { createBuyListRepository, type CreateItemInput } from "@/server/buy-list/repository";
import { createUser, hasTestDb, resetDb } from "./db";

const item: CreateItemInput = {
  category: "electronics",
  trackingMode: "exact_product",
  name: "Test laptop",
  provider: "mock",
  itemSignature: "mock:123:new",
  origin: "demo",
};

describe.skipIf(!hasTestDb)("Buy List ownership", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("users only see their own items", async () => {
    const repo = createBuyListRepository(getDb());
    const alice = await createUser("alice@example.com");
    const bob = await createUser("bob@example.com");
    await repo.create(alice.id, item);

    expect(await repo.list(alice.id)).toHaveLength(1);
    expect(await repo.list(bob.id)).toHaveLength(0);
  });

  it("another user's item reads as not found and cannot be changed or deleted", async () => {
    const repo = createBuyListRepository(getDb());
    const alice = await createUser("alice@example.com");
    const bob = await createUser("bob@example.com");
    const a = await repo.create(alice.id, item);

    expect(await repo.get(bob.id, a.id)).toBeNull();
    expect(await repo.setActive(bob.id, a.id, false)).toBe(false);
    expect(await repo.remove(bob.id, a.id)).toBe(false);

    const still = await repo.get(alice.id, a.id);
    expect(still?.active).toBe(true);
  });

  it("owners can disable and delete their items", async () => {
    const repo = createBuyListRepository(getDb());
    const alice = await createUser("alice@example.com");
    const a = await repo.create(alice.id, item);
    expect(await repo.setActive(alice.id, a.id, false)).toBe(true);
    expect((await repo.get(alice.id, a.id))?.active).toBe(false);
    expect(await repo.remove(alice.id, a.id)).toBe(true);
    expect(await repo.get(alice.id, a.id)).toBeNull();
  });

  it("create ignores any userId smuggled into input", async () => {
    const repo = createBuyListRepository(getDb());
    const alice = await createUser("alice@example.com");
    const bob = await createUser("bob@example.com");
    await repo.create(alice.id, { ...item, userId: bob.id } as CreateItemInput);
    expect(await repo.list(bob.id)).toHaveLength(0);
    expect(await repo.list(alice.id)).toHaveLength(1);
  });
});
