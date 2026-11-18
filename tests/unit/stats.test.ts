import { describe, expect, it } from "vitest";
import { computeStats, isImplausible, isStale } from "@/domain/stats/stats";

const now = new Date("2027-01-31T12:00:00Z");
const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
const o = (d: number, priceMinor: number, currency = "USD") => ({ priceMinor, currency, observedAt: daysAgo(d) });

describe("computeStats", () => {
  it("returns null with no observations", () => {
    expect(computeStats([], now)).toBeNull();
  });

  it("handles a single observation", () => {
    const s = computeStats([o(0, 10000)], now)!;
    expect(s.currentPrice).toBe(10000);
    expect(s.previousPrice).toBeUndefined();
    expect(s.changeSinceStart).toBe(0);
    expect(s.observationCount).toBe(1);
    expect(s.trackingDurationDays).toBe(0);
  });

  it("computes change, averages, low/high and windows", () => {
    const s = computeStats([o(40, 12000), o(20, 11000), o(10, 10000), o(5, 9000), o(0, 8000)], now)!;
    expect(s.currentPrice).toBe(8000);
    expect(s.previousPrice).toBe(9000);
    expect(s.changeSinceStart).toBe(-4000);
    expect(s.changeSinceStartPct).toBeCloseTo(-33.33, 1);
    expect(s.sevenDayAverage).toBe(8500);
    expect(s.thirtyDayAverage).toBe(9500); // 11000,10000,9000,8000
    expect(s.trackedLow).toBe(8000);
    expect(s.trackedHigh).toBe(12000);
    expect(s.pctAboveTrackedLow).toBe(0);
    expect(s.recentChangePct).toBeCloseTo(-20, 5); // vs 10000 (10 days ago, last ≤7d ago)
    expect(s.trackingDurationDays).toBe(40);
  });

  it("ignores zero, negative and anomaly-flagged prices", () => {
    const s = computeStats(
      [o(3, 0), o(2, -100), { ...o(1, 1), flaggedAnomaly: true }, o(0, 5000)],
      now,
    )!;
    expect(s.observationCount).toBe(1);
    expect(s.trackedLow).toBe(5000);
  });

  it("excludes observations in a different currency", () => {
    const s = computeStats([o(2, 5000, "EUR"), o(1, 6000), o(0, 6100)], now)!;
    expect(s.currency).toBe("USD");
    expect(s.observationCount).toBe(2);
    expect(s.excludedCurrencyMismatch).toBe(1);
  });

  it("is order-independent", () => {
    const a = computeStats([o(0, 100), o(2, 300), o(1, 200)], now)!;
    expect(a.firstPrice).toBe(300);
    expect(a.currentPrice).toBe(100);
  });
});

describe("staleness and anomalies", () => {
  it("isStale", () => {
    expect(isStale(daysAgo(2), 86_400_000, now)).toBe(true);
    expect(isStale(daysAgo(0.5), 86_400_000, now)).toBe(false);
    expect(isStale(null, 1, now)).toBe(false);
  });
  it("isImplausible", () => {
    expect(isImplausible(100, [10000, 10100, 9900])).toBe(true);
    expect(isImplausible(9000, [10000, 10100, 9900])).toBe(false);
    expect(isImplausible(1, [10000])).toBe(false); // too little history to judge
  });
});
