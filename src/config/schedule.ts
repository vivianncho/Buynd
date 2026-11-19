/**
 * Price-collection schedule. These are initial application defaults chosen
 * to respect provider limits and cost, not industry rules. Change them here;
 * nothing else in the codebase hard-codes intervals.
 */
const HOUR = 60 * 60 * 1000;
const MINUTE = 60 * 1000;

export const scheduleConfig = {
  flight: {
    /** Ordered by daysBeforeDeparture descending; first match wins. */
    tiers: [
      { minDaysBeforeDeparture: 61, intervalMs: 12 * HOUR },
      { minDaysBeforeDeparture: 30, intervalMs: 6 * HOUR },
      { minDaysBeforeDeparture: 14, intervalMs: 4 * HOUR },
      { minDaysBeforeDeparture: 0, intervalMs: 2 * HOUR },
    ],
    /**
     * Identical flight searches (any user) within one window of this length
     * share one provider search. Keeps search volume and cost down.
     */
    searchCacheMs: 30 * MINUTE,
  },
  electronics: {
    intervalMs: 3 * HOUR,
    /** Optional faster cadence during explicitly configured sale windows. */
    salePeriods: [] as { start: string; end: string; intervalMs: number }[],
  },
  manualRefresh: {
    /** Latest observation must be at least this old. */
    minObservationAgeMs: 30 * MINUTE,
    /** Per user + item cooldown between manual refreshes. */
    perItemCooldownMs: 30 * MINUTE,
    /** Per user across all items. */
    perUserMaxPerHour: 20,
  },
  /** An observation older than this is shown with a stale warning. */
  staleAfterMs: {
    flight: 24 * HOUR,
    electronics: 12 * HOUR,
  },
  retry: {
    maxAttempts: 5,
    baseDelayMs: 2 * MINUTE,
    maxDelayMs: 2 * HOUR,
  },
  /** Worker lease; a processing job past this is considered abandoned. */
  jobLeaseMs: 5 * MINUTE,
} as const;

/** Exponential backoff with full jitter. `random` injectable for tests. */
export function retryDelayMs(attempt: number, random: () => number = Math.random): number {
  const { baseDelayMs, maxDelayMs } = scheduleConfig.retry;
  const cap = Math.min(maxDelayMs, baseDelayMs * 2 ** Math.max(0, attempt - 1));
  return Math.round(cap / 2 + random() * (cap / 2));
}

export function nextFlightCheckIntervalMs(daysBeforeDeparture: number): number {
  for (const tier of scheduleConfig.flight.tiers) {
    if (daysBeforeDeparture >= tier.minDaysBeforeDeparture) return tier.intervalMs;
  }
  return scheduleConfig.flight.tiers.at(-1)!.intervalMs;
}
