/**
 * Scheduled price collection.
 *
 * 1. enqueue: one pending job per active item whose next_check_at is due.
 *    The partial unique index guarantees at most one open job per item.
 * 2. claim:   FOR UPDATE SKIP LOCKED + lease, so concurrent workers never
 *    take the same job; expired leases are reclaimed.
 * 3. process: refreshItem with dedupe key = job id (a retried job cannot
 *    create a second observation).
 * 4. finish:  completed | retry_scheduled (exponential backoff) | failed.
 */
import { eq, sql } from "drizzle-orm";
import type { Database } from "@/lib/db";
import { priceJobs, watchlistItems, type PriceJob } from "@/lib/db/schema";
import { retryDelayMs, scheduleConfig } from "@/config/schedule";
import { refreshItem } from "@/server/prices/refresh";

/** postgres.js raw-SQL parameters must be strings; cast explicitly. */
const ts = (d: Date) => sql`${d.toISOString()}::timestamptz`;

export async function enqueueDueJobs(db: Database, now = new Date()): Promise<number> {
  const res = await db.execute(sql`
    INSERT INTO price_jobs (watchlist_item_id, provider, status, scheduled_for)
    SELECT id, provider, 'pending', COALESCE(next_check_at, ${ts(now)})
    FROM watchlist_items
    WHERE active AND (next_check_at IS NULL OR next_check_at <= ${ts(now)})
    ON CONFLICT DO NOTHING
    RETURNING id`);
  return res.length;
}

export async function claimJobs(db: Database, limit: number, now = new Date()): Promise<PriceJob[]> {
  const lease = new Date(now.getTime() + scheduleConfig.jobLeaseMs);
  const n = ts(now);
  const rows = await db.execute(sql`
    UPDATE price_jobs SET status = 'processing', started_at = ${n}, locked_until = ${ts(lease)},
      attempt_count = attempt_count + 1, updated_at = ${n}
    WHERE id IN (
      SELECT id FROM price_jobs
      WHERE (status = 'pending' AND scheduled_for <= ${n})
         OR (status = 'retry_scheduled' AND next_retry_at <= ${n})
         OR (status = 'processing' AND locked_until < ${n})
      ORDER BY scheduled_for
      LIMIT ${limit}
      FOR UPDATE SKIP LOCKED)
    RETURNING id`);
  if (rows.length === 0) return [];
  const ids = rows.map((r) => (r as { id: string }).id);
  return db.query.priceJobs.findMany({ where: (j, { inArray }) => inArray(j.id, ids) });
}

export type WorkerSummary = { enqueued: number; claimed: number; completed: number; retried: number; failed: number };

export async function runWorker(db: Database, opts: { limit?: number; now?: Date } = {}): Promise<WorkerSummary> {
  const now = opts.now ?? new Date();
  const enqueued = await enqueueDueJobs(db, now);
  const jobs = await claimJobs(db, opts.limit ?? 25, now);
  const summary: WorkerSummary = { enqueued, claimed: jobs.length, completed: 0, retried: 0, failed: 0 };

  for (const job of jobs) {
    const [item] = await db.select().from(watchlistItems).where(eq(watchlistItems.id, job.watchlistItemId));
    if (!item || !item.active) {
      await db.update(priceJobs).set({ status: "cancelled", completedAt: now, lockedUntil: null }).where(eq(priceJobs.id, job.id));
      continue;
    }
    const r = await refreshItem(db, item, job.id, now);
    if (r.ok) {
      summary.completed++;
      await db.update(priceJobs).set({ status: "completed", completedAt: now, lockedUntil: null, errorCode: null, safeErrorMessage: null }).where(eq(priceJobs.id, job.id));
    } else if (r.retryable && job.attemptCount < scheduleConfig.retry.maxAttempts) {
      summary.retried++;
      const delay = Math.max(retryDelayMs(job.attemptCount), (r.retryAfterSeconds ?? 0) * 1000);
      await db.update(priceJobs).set({ status: "retry_scheduled", nextRetryAt: new Date(now.getTime() + delay), lockedUntil: null, errorCode: r.code, safeErrorMessage: r.message }).where(eq(priceJobs.id, job.id));
    } else {
      summary.failed++;
      await db.update(priceJobs).set({ status: "failed", completedAt: now, lockedUntil: null, errorCode: r.code, safeErrorMessage: r.message }).where(eq(priceJobs.id, job.id));
      // Permanent failure: try again at the normal cadence rather than hammering.
      await db.update(watchlistItems).set({ nextCheckAt: new Date(now.getTime() + 12 * 3_600_000) }).where(eq(watchlistItems.id, item.id));
    }
  }
  return summary;
}
