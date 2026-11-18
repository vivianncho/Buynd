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
