"use server";
/**
 * "Try the demo": creates a private, temporary demo account with a pre-filled
 * Buy List and signs the visitor in. Only works when DEMO_MODE=true.
 */
import { randomBytes, randomUUID } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/auth";
import { getSessionUser, requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import {
  DEMO_EMAIL_DOMAIN,
  DEMO_LIMITS,
  deleteDemoUser,
  deleteExpiredDemoUsers,
  isDemoEmail,
  seedDemoItems,
  takeRateLimitSlot,
} from "@/server/demo/demo";
import { demoModeEnabled } from "@/server/providers/registry";

const HOUR = 3_600_000;

/** Best-effort client key. Behind a proxy, x-forwarded-for is only as trustworthy as the proxy. */
function clientKey(h: Headers): string {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim() || "local";
  return ip.slice(0, 64);
}

export async function startDemoAction() {
  if (!demoModeEnabled()) redirect("/");
  if (await getSessionUser()) redirect("/buy-list");

  const db = getDb();
  const h = await headers();
  const allowed =
    (await takeRateLimitSlot(db, `demo-start:${clientKey(h)}`, DEMO_LIMITS.perClientPerHour, HOUR)) &&
    (await takeRateLimitSlot(db, "demo-start:all", DEMO_LIMITS.totalPerHour, HOUR));
  if (!allowed) redirect("/?demo=busy");

  await deleteExpiredDemoUsers(db);
  const result = await getAuth().api.signUpEmail({
    body: {
      email: `demo-${randomUUID()}@${DEMO_EMAIL_DOMAIN}`,
      // Never shown or stored by us; the session cookie is the only way back in.
      password: randomBytes(24).toString("base64url"),
      name: "Demo visitor",
    },
    headers: h,
  });
  await seedDemoItems(db, result.user.id);
  redirect("/buy-list?demo=welcome");
}

export async function endDemoAction() {
  const user = await requireUser();
  if (!isDemoEmail(user.email)) redirect("/buy-list");
  await getAuth().api.signOut({ headers: await headers() });
  await deleteDemoUser(getDb(), user.id);
  redirect("/");
}
