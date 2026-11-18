import { describe, expect, it } from "vitest";
import { formatMoney, parseDecimalToMinor } from "@/domain/money";

describe("parseDecimalToMinor", () => {
  it.each([
    ["899.99", "USD", 89999],
    ["185", "USD", 18500],
    ["0.1", "USD", 10],
    ["1234.50", "USD", 123450],
    ["12000", "JPY", 12000],
    ["10.00", "USD", 1000],
  ])("parses %s %s", (v, c, expected) => {
    expect(parseDecimalToMinor(v, c)).toBe(expected);
  });

  it("avoids floating-point error (0.1 + 0.2 class bugs)", () => {
    expect(parseDecimalToMinor("1.15", "USD")).toBe(115); // 1.15*100 = 114.99999 in floats
  });

  it.each(["", "abc", "-5", "1e3", "12.345", "1,000.00"])("rejects %j", (v) => {
    expect(parseDecimalToMinor(v, "USD")).toBeNull();
  });
});

describe("formatMoney", () => {
  it("formats minor units", () => {
    expect(formatMoney(89999, "USD")).toBe("$899.99");
    expect(formatMoney(12000, "JPY")).toBe("¥12,000");
  });
});
