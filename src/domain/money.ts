/**
 * Money helpers. All amounts are integer minor units (e.g. cents) paired with
 * an ISO-4217 currency code. Floats are used only for display formatting and
 * for ratios (percentages), never for stored amounts.
 */
export type Money = { amountMinor: number; currency: string };

const MINOR_DIGITS: Record<string, number> = { JPY: 0, KRW: 0 };

export function minorDigits(currency: string): number {
  return MINOR_DIGITS[currency.toUpperCase()] ?? 2;
}

/**
 * Parses a decimal string such as "1234.50" (as returned by provider APIs)
 * into minor units without floating-point arithmetic. Returns null for
 * anything that is not a well-formed non-negative decimal.
 */
export function parseDecimalToMinor(value: string, currency: string): number | null {
  const digits = minorDigits(currency);
  const m = /^(\d+)(?:\.(\d+))?$/.exec(value.trim());
  if (!m) return null;
  const [, whole, frac = ""] = m;
  if (frac.length > digits && /[1-9]/.test(frac.slice(digits))) return null;
  const minor = Number(whole) * 10 ** digits + Number(frac.slice(0, digits).padEnd(digits, "0") || "0");
  return Number.isSafeInteger(minor) ? minor : null;
}

export function formatMoney(amountMinor: number, currency: string, locale = "en-US"): string {
  const digits = minorDigits(currency);
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(amountMinor / 10 ** digits);
}
