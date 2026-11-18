/**
 * Buy Score contract (implementation arrives in Phase 4).
 *
 * The score is deterministic and rule-based. No LLM or ML model is involved.
 * It describes how the current price compares with prices this app has
 * actually observed; it does not predict future prices.
 */
export type Category = "flight" | "electronics";

export type ScoreInput = {
  /** All prices are integer minor units in a single currency. */
  currentPrice: number;
  sevenDayAverage?: number;
  thirtyDayAverage?: number;
  trackedLow?: number;
  trackedHigh?: number;
  /** Percent change vs. the reference price; negative = cheaper. */
  recentChangePercentage?: number;
  observationCount: number;
  trackingDurationDays: number;
  /** Share of scheduled checks that succeeded, 0..1. */
  successfulCheckRatio?: number;
  category: Category;
  /** Extension point for future category factors. Unused in V1. */
  categoryContext?: Record<string, unknown>;
};

export type Recommendation =
  | "BUY"
  | "GOOD_PRICE"
  | "WATCH"
  | "WAIT"
  | "EXPENSIVE"
  | "INSUFFICIENT_DATA";

export type Confidence = "limited" | "moderate" | "strong";

export type ScoreBreakdown = {
  /** 0..35 */ averageComparison: number;
  /** 0..30 */ trackedLowDistance: number;
  /** 0..20 */ recentDirection: number;
  /** 0..15 */ dataConfidence: number;
};

export type ScoreResult = {
  score: number;
  recommendation: Recommendation;
  explanation: string;
  breakdown: ScoreBreakdown;
  confidence: Confidence;
  modelVersion: string;
};

export type ScoreFn = (input: ScoreInput) => ScoreResult;
