/**
 * Server environment validation.
 *
 * Variables are validated lazily (on first use) rather than at import time
 * so that `next build` can run without production secrets. Each group is
 * validated only when the feature that needs it is used, which lets the app
 * run before provider credentials exist (Phase 1 needs only the core group).
 *
 * Nothing in this module may be imported by client components.
 */
import { z } from "zod";

const coreSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  DATABASE_URL: z
    .string()
    .url()
    .refine((v) => v.startsWith("postgres://") || v.startsWith("postgresql://"), {
      message: "must be a postgres:// or postgresql:// connection string",
    }),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "must be at least 32 characters (generate with `openssl rand -base64 32`)"),
  /** Public base URL of the app, e.g. https://buynd.example.com */
  APP_URL: z.string().url(),
  /**
   * When "true" the app may show clearly labelled demo data and use the mock
   * provider. Must be false in production.
   */
  DEMO_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /**
   * Explicit acknowledgement that this production deployment is a labelled
   * demonstration site (no live prices). Required for DEMO_MODE in production.
   */
  ALLOW_DEMO_IN_PRODUCTION: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
});

export type CoreEnv = z.infer<typeof coreSchema>;

export class EnvError extends Error {
  constructor(group: string, issues: z.core.$ZodIssue[]) {
    // Report variable names and problems only, never values.
    const detail = issues
      .map((i) => `  - ${i.path.join(".") || "(root)"}: ${i.message}`)
      .join("\n");
    super(`Invalid ${group} environment variables:\n${detail}`);
    this.name = "EnvError";
  }
}

export function parseCoreEnv(source: Record<string, string | undefined>): CoreEnv {
  const result = coreSchema.safeParse(source);
  if (!result.success) throw new EnvError("core", result.error.issues);
  if (result.data.NODE_ENV === "production" && result.data.DEMO_MODE && !result.data.ALLOW_DEMO_IN_PRODUCTION) {
    throw new EnvError("core", [
      {
        code: "custom",
        path: ["DEMO_MODE"],
        message: "must not be enabled in production unless ALLOW_DEMO_IN_PRODUCTION=true (labelled demo site)",
        input: undefined,
      },
    ]);
  }
  return result.data;
}

let cachedCore: CoreEnv | undefined;

export function coreEnv(): CoreEnv {
  cachedCore ??= parseCoreEnv(process.env);
  return cachedCore;
}

/* Provider / feature groups. Validated only when the feature is used. */

const cronSchema = z.object({
  CRON_SECRET: z.string().min(32),
});

export function cronEnv() {
  const r = cronSchema.safeParse(process.env);
  if (!r.success) throw new EnvError("scheduler", r.error.issues);
  return r.data;
}

/* Duffel (flights). Validated only when a Duffel search runs. */

const duffelSchema = z.object({
  DUFFEL_ACCESS_TOKEN: z
    .string()
    .regex(/^duffel_(test|live)_[A-Za-z0-9_-]+$/, "must be a Duffel access token (duffel_test_… or duffel_live_…)"),
  /**
   * Explicit acknowledgement that live (billable, real-fare) searches are
   * allowed. Live use needs Duffel's confirmation of the use case first
   * (see PROJECT_STATUS.md, Duffel verification notes).
   */
  DUFFEL_ALLOW_LIVE: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  /** Hard cap on search calls per calendar month (UTC), per mode. */
  DUFFEL_MONTHLY_SEARCH_BUDGET: z.coerce.number().int().min(0).max(1_000_000).default(1000),
});

export type DuffelEnv = z.infer<typeof duffelSchema> & { mode: "test" | "live" };

export function parseDuffelEnv(source: Record<string, string | undefined>): DuffelEnv {
  const r = duffelSchema.safeParse(source);
  if (!r.success) throw new EnvError("Duffel", r.error.issues);
  const mode = r.data.DUFFEL_ACCESS_TOKEN.startsWith("duffel_live_") ? "live" : "test";
  if (mode === "live" && !r.data.DUFFEL_ALLOW_LIVE) {
    throw new EnvError("Duffel", [
      {
        code: "custom",
        path: ["DUFFEL_ACCESS_TOKEN"],
        message: "is a live token; set DUFFEL_ALLOW_LIVE=true only after Duffel has confirmed search-only price tracking",
        input: undefined,
      },
    ]);
  }
  return { ...r.data, mode };
}

export function duffelEnv(): DuffelEnv {
  return parseDuffelEnv(process.env);
}

/** True when a Duffel token is present (it may still fail validation on use). */
export function duffelConfigured(): boolean {
  return Boolean(process.env.DUFFEL_ACCESS_TOKEN);
}
