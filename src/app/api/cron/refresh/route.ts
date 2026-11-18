import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db";
import { cronEnv } from "@/lib/env";
import { runWorker } from "@/server/jobs/worker";

export const dynamic = "force-dynamic";

function authorized(req: Request): boolean {
  let secret: string;
  try {
    secret = cronEnv().CRON_SECRET;
  } catch {
    return false; // not configured → endpoint is disabled
  }
  const given = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${secret}`);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Called by the platform scheduler (Vercel Cron, Supabase Cron, GitHub Actions…). */
export async function POST(req: Request) {
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const summary = await runWorker(getDb());
  return Response.json(summary);
}

export const GET = POST;
