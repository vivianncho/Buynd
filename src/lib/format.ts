import { formatMoney } from "@/domain/money";
import type { Recommendation } from "@/domain/scoring/types";

export const money = (minor: number, currency = "USD") => formatMoney(minor, currency);

export function signedMoney(minor: number, currency = "USD") {
  if (minor === 0) return formatMoney(0, currency);
  return `${minor < 0 ? "−" : "+"}${formatMoney(Math.abs(minor), currency)}`;
}

export function signedPct(p: number, digits = 1) {
  const r = Number(p.toFixed(digits));
  if (r === 0) return `0.${"0".repeat(digits)}%`;
  return `${r < 0 ? "−" : "+"}${Math.abs(r).toFixed(digits)}%`;
}

export function relativeTime(d: Date, now = new Date()) {
  const s = Math.round((now.getTime() - d.getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const days = Math.round(h / 24);
  return `${days} days ago`;
}

export const shortDate = (d: Date) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
export const dateTime = (d: Date) =>
  d.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

export const RECOMMENDATION: Record<Recommendation, { label: string; tone: "positive" | "caution" | "negative" | "neutral"; headline: string }> = {
  BUY: { label: "BUY", tone: "positive", headline: "Good time to buy" },
  GOOD_PRICE: { label: "GOOD PRICE", tone: "positive", headline: "Good price" },
  WATCH: { label: "WATCH", tone: "caution", headline: "Worth watching" },
  WAIT: { label: "WAIT", tone: "negative", headline: "Consider waiting" },
  EXPENSIVE: { label: "EXPENSIVE", tone: "negative", headline: "Above its usual price" },
  INSUFFICIENT_DATA: { label: "LIMITED DATA", tone: "caution", headline: "Not enough history yet" },
};

export const toneText = {
  positive: "text-positive",
  caution: "text-caution",
  negative: "text-negative",
  neutral: "text-ink-muted",
} as const;

/** Price movement tone: declines are favorable for a buyer. */
export function moveTone(changePct: number | undefined): keyof typeof toneText {
  if (changePct === undefined || Math.abs(changePct) < 0.5) return "neutral";
  return changePct < 0 ? "positive" : "negative";
}
