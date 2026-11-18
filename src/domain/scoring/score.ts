/**
 * Buy Score V1: deterministic, rule-based, explainable.
 * Describes the current price relative to observed history. Not a prediction.
 */
import type { Confidence, Recommendation, ScoreBreakdown, ScoreInput, ScoreResult } from "./types";

export const MODEL_VERSION = "v1";

/** |change| within this band (percent) counts as "roughly flat". */
export const FLAT_BAND_PCT = 2;

export const MIN_OBSERVATIONS = 3;
export const MIN_TRACKING_DAYS = 1;

export function averageComparisonPoints(current: number, avg30?: number): number {
  if (!avg30) return 0;
  const below = ((avg30 - current) / avg30) * 100;
  if (below >= 15) return 35;
  if (below >= 10) return 28;
  if (below >= 5) return 20;
  if (below > 0) return 10;
  return 0;
}

export function trackedLowPoints(current: number, low?: number): number {
  if (!low) return 0;
  const above = ((current - low) / low) * 100;
  if (above <= 2) return 30;
  if (above <= 5) return 25;
  if (above <= 10) return 15;
  if (above <= 20) return 5;
  return 0;
}

export function recentDirectionPoints(changePct?: number): number {
  if (changePct === undefined) return 0;
  if (changePct <= -15) return 20;
  if (changePct <= -10) return 15;
  if (changePct <= -5) return 10;
  if (changePct <= FLAT_BAND_PCT) return 5; // roughly flat (or a small decline)
  return 0; // increasing materially
}

export function dataConfidencePoints(count: number, days: number, successRatio = 1): number {
  const countPart = Math.min(count / 30, 1) * 6;
  const durationPart = Math.min(days / 30, 1) * 6;
  const consistency = Math.max(0, Math.min(successRatio, 1)) * 3;
  return Math.round(countPart + durationPart + consistency);
}

export function confidenceLevel(count: number, days: number): Confidence {
  if (count >= 30 && days >= 21) return "strong";
  if (count >= 10 && days >= 7) return "moderate";
  return "limited";
}

export function labelFor(score: number): Exclude<Recommendation, "INSUFFICIENT_DATA"> {
  if (score >= 85) return "BUY";
  if (score >= 70) return "GOOD_PRICE";
  if (score >= 50) return "WATCH";
  if (score >= 30) return "WAIT";
  return "EXPENSIVE";
}

const fmtPct = (n: number) => `${Math.abs(n).toFixed(1)}%`;

function explain(input: ScoreInput): string {
  const parts: string[] = [];
  const { currentPrice: c, thirtyDayAverage: a, trackedLow: l } = input;
  if (a) {
    const d = ((c - a) / a) * 100;
    parts.push(
      Math.abs(d) < 0.05 ? "Current price equals its 30-day average" : `Current price is ${fmtPct(d)} ${d < 0 ? "below" : "above"} its 30-day average`,
    );
  }
  if (l) {
    const d = ((c - l) / l) * 100;
    parts.push(d < 0.05 ? "at the lowest price tracked" : `${fmtPct(d)} above the lowest price tracked`);
  }
  return parts.length ? `${parts.join(" and ")}.` : "Not enough price history to compare.";
}

export function calculateBuyScore(input: ScoreInput): ScoreResult {
  const breakdown: ScoreBreakdown = {
    averageComparison: averageComparisonPoints(input.currentPrice, input.thirtyDayAverage),
    trackedLowDistance: trackedLowPoints(input.currentPrice, input.trackedLow),
    recentDirection: recentDirectionPoints(input.recentChangePercentage),
    dataConfidence: dataConfidencePoints(
      input.observationCount,
      input.trackingDurationDays,
      input.successfulCheckRatio,
    ),
  };
  const score = Math.max(
    0,
    Math.min(100, breakdown.averageComparison + breakdown.trackedLowDistance + breakdown.recentDirection + breakdown.dataConfidence),
  );
  const confidence = confidenceLevel(input.observationCount, input.trackingDurationDays);
  const insufficient =
    input.observationCount < MIN_OBSERVATIONS || input.trackingDurationDays < MIN_TRACKING_DAYS;

  let explanation = explain(input);
  if (insufficient) {
    explanation = `Based on ${input.observationCount} observation${input.observationCount === 1 ? "" : "s"} so far. Continue tracking before relying on a score.`;
  } else if (confidence === "limited") {
    explanation += ` Limited price history: ${input.observationCount} observations over ${Math.max(1, Math.round(input.trackingDurationDays))} days.`;
  }

  return {
    score,
    recommendation: insufficient ? "INSUFFICIENT_DATA" : labelFor(score),
    explanation,
    breakdown,
    confidence,
    modelVersion: MODEL_VERSION,
  };
}
