/**
 * Authentication (Better Auth, email + password, database sessions).
 *
 * - Passwords are hashed with scrypt by Better Auth; hashes live in
 *   accounts.password and are never selected by application code.
 * - Sessions are opaque tokens stored in the sessions table and sent as an
 *   HttpOnly, SameSite=Lax cookie (Secure in production).
 * - CSRF: Better Auth rejects state-changing requests whose Origin is not in
 *   trustedOrigins. App mutations use Next.js Server Actions, which perform
 *   their own Origin/Host check.
 * - Rate limits are stored in Postgres so they hold across instances.
 */
import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { nextCookies } from "better-auth/next-js";
import { getDb, schema } from "@/lib/db";
import { coreEnv } from "@/lib/env";

function createAuth() {
  const env = coreEnv();
  return betterAuth({
    appName: "Buynd",
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.APP_URL,
    trustedOrigins: [env.APP_URL],
    database: drizzleAdapter(getDb(), {
      provider: "pg",
      usePlural: true,
      schema: {
        users: schema.users,
        sessions: schema.sessions,
        accounts: schema.accounts,
        verifications: schema.verifications,
        rateLimits: schema.rateLimits,
      },
    }),
    advanced: {
      database: { generateId: "uuid" },
      useSecureCookies: env.NODE_ENV === "production",
      // Better Auth skips its Origin (CSRF) check when NODE_ENV=test. Pin it
      // on so tests exercise the same protection production uses.
      disableOriginCheck: false,
    },
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      autoSignIn: true,
      // Email verification is deferred until an email provider is configured
      // (Phase 8). Tracked as a known limitation in PROJECT_STATUS.md.
      requireEmailVerification: false,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24, // refresh expiry at most daily
    },
    rateLimit: {
      enabled: env.NODE_ENV !== "test",
      storage: "database",
      modelName: "rateLimit",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": { window: 60, max: 5 },
        "/sign-up/email": { window: 60, max: 3 },
      },
    },
    // nextCookies lets Server Actions set auth cookies. Must be last.
    plugins: [nextCookies()],
  });
}

export type Auth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as { __buyndAuth?: Auth };

export function getAuth(): Auth {
  globalForAuth.__buyndAuth ??= createAuth();
  return globalForAuth.__buyndAuth;
}
