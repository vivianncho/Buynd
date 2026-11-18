/**
 * Price statistics computed from stored observations only.
 * No interpolation: missing periods simply have no observations.
 */
export type ObservationPoint = {
  priceMinor: number;
  currency: string;
  observedAt: Date;
  flaggedAnomaly?: boolean;
};

export type PriceStats = {
  currency: string;
  currentPrice: number;
  previousPrice?: number;
  firstPrice: number;
  /** current - first (since tracking began) */
  changeSinceStart: number;
  changeSinceStartPct: number;
  /** current - previous observation */
  changeSincePrevious?: number;
  changeSincePreviousPct?: number;
  /** vs. price ~7 days ago (or first observation if tracked < 7 days) */
  recentChangePct: number;
  sevenDayAverage?: number;
  thirtyDayAverage?: number;
  trackedLow: number;
  trackedHigh: number;
  observationCount: number;
  trackingStartedAt: Date;
  lastObservedAt: Date;
  trackingDurationDays: number;
  pctAboveTrackedLow: number;
  /** positive = current is below the 30-day average */
  pctBelowThirtyDayAverage?: number;
  /** Observations excluded because their currency differs from the current one. */
  excludedCurrencyMismatch: number;
};

const DAY = 86_400_000;

export const pct = (from: number, to: number) => (from === 0 ? 0 : ((to - from) / from) * 100);

function average(values: number[]): number | undefined {
  if (values.length === 0) return undefined;
  return Math.round(values.reduce((a, b) => a + b, 0) / values.length);
}

/**
 * Returns null when there are no usable observations.
 * Invalid prices (<= 0, non-integer) and anomaly-flagged points are ignored.
 */
export function computeStats(input: ObservationPoint[], now: Date = new Date()): PriceStats | null {
  const valid = input
    .filter((o) => Number.isInteger(o.priceMinor) && o.priceMinor > 0 && !o.flaggedAnomaly)
    .sort((a, b) => a.observedAt.getTime() - b.observedAt.getTime());
  if (valid.length === 0) return null;

  const latest = valid[valid.length - 1];
  const currency = latest.currency;
  const obs = valid.filter((o) => o.currency === currency);
  const excludedCurrencyMismatch = valid.length - obs.length;

  const prices = obs.map((o) => o.priceMinor);
  const first = obs[0];
  const current = latest.priceMinor;
  const previous = obs.length > 1 ? obs[obs.length - 2].priceMinor : undefined;

  const inWindow = (days: number) =>
    obs.filter((o) => now.getTime() - o.observedAt.getTime() <= days * DAY).map((o) => o.priceMinor);

  // Reference for "recent direction": latest observation at or before 7 days ago,
  // otherwise the first observation.
  const weekAgo = now.getTime() - 7 * DAY;
  const reference = [...obs].reverse().find((o) => o.observedAt.getTime() <= weekAgo) ?? first;

  const trackedLow = Math.min(...prices);
  const trackedHigh = Math.max(...prices);
  const thirtyDayAverage = average(inWindow(30));

  return {
    currency,
    currentPrice: current,
    previousPrice: previous,
    firstPrice: first.priceMinor,
    changeSinceStart: current - first.priceMinor,
    changeSinceStartPct: pct(first.priceMinor, current),
    changeSincePrevious: previous === undefined ? undefined : current - previous,
    changeSincePreviousPct: previous === undefined ? undefined : pct(previous, current),
    recentChangePct: pct(reference.priceMinor, current),
    sevenDayAverage: average(inWindow(7)),
    thirtyDayAverage,
    trackedLow,
    trackedHigh,
    observationCount: obs.length,
    trackingStartedAt: first.observedAt,
    lastObservedAt: latest.observedAt,
    trackingDurationDays: (latest.observedAt.getTime() - first.observedAt.getTime()) / DAY,
    pctAboveTrackedLow: pct(trackedLow, current),
    pctBelowThirtyDayAverage:
      thirtyDayAverage === undefined ? undefined : -pct(thirtyDayAverage, current),
    excludedCurrencyMismatch,
  };
}

export function isStale(lastObservedAt: Date | null | undefined, staleAfterMs: number, now = new Date()): boolean {
  if (!lastObservedAt) return false;
  return now.getTime() - lastObservedAt.getTime() > staleAfterMs;
}

/**
 * Flags a new price as implausible if it differs from the median of recent
 * prices by more than `maxRatio` (e.g. 0.6 = ±60%). Flagged observations are
 * stored but excluded from stats and alerts until reviewed.
 */
export function isImplausible(newPrice: number, recent: number[], maxRatio = 0.6): boolean {
  if (recent.length < 3) return false;
  const sorted = [...recent].sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  return Math.abs(newPrice - median) / median > maxRatio;
}
