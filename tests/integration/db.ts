import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db";

export const hasTestDb = Boolean(process.env.TEST_DATABASE_URL);

export async function resetDb() {
  if (!process.env.TEST_DATABASE_URL || process.env.DATABASE_URL !== process.env.TEST_DATABASE_URL) {
    throw new Error("Refusing to truncate: DATABASE_URL is not TEST_DATABASE_URL");
  }
  await getDb().execute(sql`
    TRUNCATE users, sessions, accounts, verifications, rate_limits,
      watchlist_items, price_observations, buy_scores,
      alert_rules, alert_events, price_jobs, flight_search_cache
    RESTART IDENTITY CASCADE`);
}

export async function createUser(email: string) {
  const { users } = await import("@/lib/db/schema");
  const [u] = await getDb().insert(users).values({ email, name: email.split("@")[0] }).returning();
  return u;
}
