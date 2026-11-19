import { describe, expect, it } from "vitest";
import { EnvError, parseCoreEnv, parseDuffelEnv } from "@/lib/env";

const valid = {
  NODE_ENV: "development",
  DATABASE_URL: "postgresql://u:p@localhost:5432/db",
  BETTER_AUTH_SECRET: "x".repeat(32),
  APP_URL: "http://localhost:3000",
};

describe("parseCoreEnv", () => {
  it("accepts a valid environment and defaults DEMO_MODE to false", () => {
    expect(parseCoreEnv(valid).DEMO_MODE).toBe(false);
  });

  it("rejects a missing DATABASE_URL", () => {
    expect(() => parseCoreEnv({ ...valid, DATABASE_URL: undefined })).toThrow(EnvError);
  });

  it("rejects non-postgres database URLs", () => {
    expect(() => parseCoreEnv({ ...valid, DATABASE_URL: "mysql://u:p@h/db" })).toThrow(/postgres/);
  });

  it("rejects a short auth secret", () => {
    expect(() => parseCoreEnv({ ...valid, BETTER_AUTH_SECRET: "short" })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("refuses DEMO_MODE in production", () => {
    expect(() => parseCoreEnv({ ...valid, NODE_ENV: "production", DEMO_MODE: "true" })).toThrow(/DEMO_MODE/);
  });

  it("allows a production demo site only with explicit acknowledgement", () => {
    expect(parseCoreEnv({ ...valid, NODE_ENV: "production", DEMO_MODE: "true", ALLOW_DEMO_IN_PRODUCTION: "true" }).DEMO_MODE).toBe(true);
  });

  it("never includes variable values in the error message", () => {
    const secret = "postgresql-but-not-a-url-SECRETVALUE";
    try {
      parseCoreEnv({ ...valid, DATABASE_URL: secret });
      expect.unreachable();
    } catch (e) {
      expect((e as Error).message).not.toContain("SECRETVALUE");
    }
  });
});

describe("parseDuffelEnv", () => {
  const TEST = "duffel_test_abcDEF123_-xyz";
  it("accepts a test token with defaults (budget 1000, live not allowed)", () => {
    expect(parseDuffelEnv({ DUFFEL_ACCESS_TOKEN: TEST })).toMatchObject({ mode: "test", DUFFEL_ALLOW_LIVE: false, DUFFEL_MONTHLY_SEARCH_BUDGET: 1000 });
    expect(parseDuffelEnv({ DUFFEL_ACCESS_TOKEN: TEST, DUFFEL_MONTHLY_SEARCH_BUDGET: "50" }).DUFFEL_MONTHLY_SEARCH_BUDGET).toBe(50);
  });

  it("refuses a live token unless DUFFEL_ALLOW_LIVE=true", () => {
    expect(() => parseDuffelEnv({ DUFFEL_ACCESS_TOKEN: "duffel_live_abc" })).toThrow(/DUFFEL_ALLOW_LIVE/);
    expect(parseDuffelEnv({ DUFFEL_ACCESS_TOKEN: "duffel_live_abc", DUFFEL_ALLOW_LIVE: "true" }).mode).toBe("live");
  });

  it("rejects malformed tokens without echoing them", () => {
    try {
      parseDuffelEnv({ DUFFEL_ACCESS_TOKEN: "SECRETVALUE" });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(EnvError);
      expect((e as Error).message).not.toContain("SECRETVALUE");
    }
    expect(() => parseDuffelEnv({})).toThrow(EnvError);
    expect(() => parseDuffelEnv({ DUFFEL_ACCESS_TOKEN: TEST, DUFFEL_MONTHLY_SEARCH_BUDGET: "-1" })).toThrow(EnvError);
  });
});
