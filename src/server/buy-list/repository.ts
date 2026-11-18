/**
 * Ownership-scoped data access for Buy List items.
 *
 * OWNERSHIP POLICY: every function takes the authenticated userId as its first
 * argument and includes `user_id = $userId` in the WHERE clause of every
 * read and write. An item owned by someone else is indistinguishable from an
 * item that does not exist (both return null / false), so ids cannot be
 * probed. Route handlers and server actions must obtain userId from
 * requireUser(), never from request input.
 *
 * Tests: tests/integration/ownership.test.ts
 */
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { watchlistItems, type NewWatchlistItem, type WatchlistItem } from "@/lib/db/schema";

export type CreateItemInput = Omit<
  NewWatchlistItem,
  "id" | "userId" | "createdAt" | "updatedAt"
>;

export function createBuyListRepository(db: Database) {
  return {
    async list(userId: string): Promise<WatchlistItem[]> {
      return db
        .select()
        .from(watchlistItems)
        .where(eq(watchlistItems.userId, userId))
        .orderBy(desc(watchlistItems.createdAt));
    },

    async get(userId: string, itemId: string): Promise<WatchlistItem | null> {
      const [row] = await db
        .select()
        .from(watchlistItems)
        .where(and(eq(watchlistItems.id, itemId), eq(watchlistItems.userId, userId)))
        .limit(1);
      return row ?? null;
    },

    async create(userId: string, input: CreateItemInput): Promise<WatchlistItem> {
      const [row] = await db
        .insert(watchlistItems)
        .values({ ...input, userId })
        .returning();
      return row;
    },

    async setActive(userId: string, itemId: string, active: boolean): Promise<boolean> {
      const rows = await db
        .update(watchlistItems)
        .set({ active })
        .where(and(eq(watchlistItems.id, itemId), eq(watchlistItems.userId, userId)))
        .returning({ id: watchlistItems.id });
      return rows.length === 1;
    },

    async remove(userId: string, itemId: string): Promise<boolean> {
      const rows = await db
        .delete(watchlistItems)
        .where(and(eq(watchlistItems.id, itemId), eq(watchlistItems.userId, userId)))
        .returning({ id: watchlistItems.id });
      return rows.length === 1;
    },
  };
}

export type BuyListRepository = ReturnType<typeof createBuyListRepository>;
