import { describe, expect, it } from "vitest";
import {
  averageComparisonPoints as avg,
  calculateBuyScore,
  confidenceLevel,
  dataConfidencePoints,
  labelFor,
  recentDirectionPoints as dir,
  trackedLowPoints as low,
} from "@/domain/scoring/score";

describe("price vs 30-day average (max 35)", () => {
  it.each([
    [8500, 10000, 35], // 15% below
    [8501, 10000, 28], // 14.99%
    [9000, 10000, 28], // 10%
    [9500, 10000, 20], // 5%
    [9999, 10000, 10], // just below
    [10000, 10000, 0], // at average
    [11000, 10000, 0], // above
  ])("%i vs %i → %i", (c, a, p) => expect(avg(c, a)).toBe(p));
  it("no average → 0", () => expect(avg(100, undefined)).toBe(0));
});

describe("distance from tracked low (max 30)", () => {
  it.each([
    [10000, 10000, 30],
    [10200, 10000, 30], // 2%
    [10201, 10000, 25],
    [10500, 10000, 25], // 5%
    [10501, 10000, 15],
    [11000, 10000, 15], // 10%
    [11001, 10000, 5],
    [12000, 10000, 5], // 20%
    [12001, 10000, 0],
  ])("%i vs low %i → %i", (c, l, p) => expect(low(c, l)).toBe(p));
});

describe("recent direction (max 20)", () => {
  it.each([
    [-20, 20], [-15, 20], [-14.9, 15], [-10, 15], [-9.9, 10], [-5, 10],
    [-4.9, 5], [0, 5], [2, 5], [2.1, 0], [10, 0],
  ])("%d%% → %i", (c, p) => expect(dir(c)).toBe(p));
});

describe("data confidence (max 15)", () => {
  it("does not award full confidence for a few observations", () => {
    expect(dataConfidencePoints(3, 1)).toBeLessThan(6);
  });
  it("awards full confidence for 30+ observations over 30+ days", () => {
    expect(dataConfidencePoints(60, 45, 1)).toBe(15);
  });
  it("levels", () => {
    expect(confidenceLevel(8, 2)).toBe("limited");
    expect(confidenceLevel(12, 8)).toBe("moderate");
    expect(confidenceLevel(40, 25)).toBe("strong");
  });
});

describe("labels", () => {
  it.each([[100, "BUY"], [85, "BUY"], [84, "GOOD_PRICE"], [70, "GOOD_PRICE"], [69, "WATCH"], [50, "WATCH"], [49, "WAIT"], [30, "WAIT"], [29, "EXPENSIVE"], [0, "EXPENSIVE"]])(
    "%i → %s",
    (s, l) => expect(labelFor(s)).toBe(l),
  );
});

describe("calculateBuyScore", () => {
  const base = { category: "electronics" as const, observationCount: 40, trackingDurationDays: 30 };

  it("scores a strong opportunity and explains it", () => {
    const r = calculateBuyScore({ ...base, currentPrice: 8500, thirtyDayAverage: 10000, trackedLow: 8400, recentChangePercentage: -16 });
    expect(r.breakdown).toEqual({ averageComparison: 35, trackedLowDistance: 30, recentDirection: 20, dataConfidence: 15 });
    expect(r.score).toBe(100);
    expect(r.recommendation).toBe("BUY");
    expect(r.explanation).toBe("Current price is 15.0% below its 30-day average and 1.2% above the lowest price tracked.");
  });

  it("marks thin history as INSUFFICIENT_DATA", () => {
    const r = calculateBuyScore({ ...base, observationCount: 1, trackingDurationDays: 0, currentPrice: 100 });
    expect(r.recommendation).toBe("INSUFFICIENT_DATA");
    expect(r.confidence).toBe("limited");
    expect(r.explanation).toMatch(/1 observation so far/);
  });

  it("calls out limited history even when a label is given", () => {
    const r = calculateBuyScore({ ...base, observationCount: 8, trackingDurationDays: 2, currentPrice: 9000, thirtyDayAverage: 10000, trackedLow: 9000, recentChangePercentage: -10 });
    expect(r.recommendation).not.toBe("INSUFFICIENT_DATA");
    expect(r.explanation).toMatch(/Limited price history: 8 observations over 2 days/);
  });

  it("an expensive item scores low", () => {
    const r = calculateBuyScore({ ...base, currentPrice: 13000, thirtyDayAverage: 10000, trackedLow: 9000, recentChangePercentage: 12 });
    expect(r.score).toBe(15);
    expect(r.recommendation).toBe("EXPENSIVE");
  });
});
