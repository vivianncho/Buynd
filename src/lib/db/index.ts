/**
 * PostgreSQL connection (postgres.js + Drizzle).
 *
 * A single pool is reused across hot reloads in development. The connection
 * is created lazily so importing this module never requires DATABASE_URL.
 */
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { coreEnv } from "@/lib/env";
import * as schema from "./schema";

export type Database = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as {
  __buyndSql?: postgres.Sql;
  __buyndDb?: Database;
};

export function getDb(): Database {
  if (!globalForDb.__buyndDb) {
    const sql = postgres(coreEnv().DATABASE_URL, {
      max: 10,
      // Prepared statements break behind transaction-mode poolers
      // (e.g. Supabase/Neon pooled URLs).
      prepare: false,
    });
    globalForDb.__buyndSql = sql;
    globalForDb.__buyndDb = drizzle(sql, { schema, casing: "snake_case" });
  }
  return globalForDb.__buyndDb;
}

export async function closeDb() {
  await globalForDb.__buyndSql?.end({ timeout: 5 });
  globalForDb.__buyndSql = undefined;
  globalForDb.__buyndDb = undefined;
}

export { schema };
