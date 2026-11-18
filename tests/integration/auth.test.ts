/**
 * Exercises the real auth HTTP handler (the same one mounted at
 * /api/auth/[...all]) against the test database.
 */
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { getAuth } from "@/lib/auth/auth";
import { closeDb } from "@/lib/db";
import { hasTestDb, resetDb } from "./db";

const base = process.env.APP_URL!;

function post(path: string, body: unknown, cookie?: string) {
  return getAuth().handler(
    new Request(`${base}/api/auth${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: base,
        ...(cookie ? { cookie } : {}),
      },
      body: JSON.stringify(body),
    }),
  );
}

function sessionCookie(res: Response): string {
  const raw = res.headers.getSetCookie().find((c) => c.includes("session_token"));
  if (!raw) throw new Error("no session cookie");
  return raw.split(";")[0];
}

async function getSession(cookie?: string) {
  const res = await getAuth().handler(
    new Request(`${base}/api/auth/get-session`, { headers: cookie ? { cookie } : {} }),
  );
  return res.json();
}

describe.skipIf(!hasTestDb)("authentication", () => {
  beforeEach(resetDb);
  afterAll(closeDb);

  it("registers, sets an HttpOnly session cookie, and resolves the session", async () => {
    const res = await post("/sign-up/email", { email: "new@example.com", password: "correct horse 1", name: "New" });
    expect(res.status).toBe(200);
    const setCookie = res.headers.getSetCookie().find((c) => c.includes("session_token"))!;
    expect(setCookie).toMatch(/HttpOnly/i);
    expect(setCookie).toMatch(/SameSite=Lax/i);
    const session = await getSession(sessionCookie(res));
    expect(session.user.email).toBe("new@example.com");
  });

  it("signs in with the right password and rejects the wrong one", async () => {
    await post("/sign-up/email", { email: "u@example.com", password: "correct horse 1", name: "U" });
    expect((await post("/sign-in/email", { email: "u@example.com", password: "wrong password" })).status).toBe(401);
    const ok = await post("/sign-in/email", { email: "u@example.com", password: "correct horse 1" });
    expect(ok.status).toBe(200);
  });

  it("enforces minimum password length on the server", async () => {
    const res = await post("/sign-up/email", { email: "s@example.com", password: "short", name: "S" });
    expect(res.status).toBe(400);
  });

  it("rejects cross-origin state-changing requests (CSRF)", async () => {
    const res = await getAuth().handler(
      new Request(`${base}/api/auth/sign-up/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://evil.example", cookie: "x=1" },
        body: JSON.stringify({ email: "e@example.com", password: "correct horse 1", name: "E" }),
      }),
    );
    expect(res.status).toBe(403);
  });

  it("returns no session without a cookie or after sign-out", async () => {
    expect(await getSession()).toBeNull();
    const res = await post("/sign-up/email", { email: "o@example.com", password: "correct horse 1", name: "O" });
    const cookie = sessionCookie(res);
    await post("/sign-out", {}, cookie);
    expect(await getSession(cookie)).toBeNull();
  });
});
