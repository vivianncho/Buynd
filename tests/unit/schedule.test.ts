import { describe, expect, it } from "vitest";
import { nextFlightCheckIntervalMs, retryDelayMs, scheduleConfig } from "@/config/schedule";

const H = 3_600_000;

describe("flight check interval", () => {
  it.each([
    [120, 12 * H],
    [61, 12 * H],
    [60, 6 * H],
    [30, 6 * H],
    [29, 4 * H],
    [14, 4 * H],
    [13, 2 * H],
    [0, 2 * H],
    [-1, 2 * H],
  ])("%i days before departure → %i ms", (days, ms) => {
    expect(nextFlightCheckIntervalMs(days)).toBe(ms);
  });
});

describe("retryDelayMs", () => {
  it("grows exponentially and is capped", () => {
    const max = () => 1;
    expect(retryDelayMs(1, max)).toBe(scheduleConfig.retry.baseDelayMs);
    expect(retryDelayMs(2, max)).toBe(scheduleConfig.retry.baseDelayMs * 2);
    expect(retryDelayMs(50, max)).toBe(scheduleConfig.retry.maxDelayMs);
  });

  it("applies jitter within [cap/2, cap]", () => {
    expect(retryDelayMs(1, () => 0)).toBe(scheduleConfig.retry.baseDelayMs / 2);
  });
});
