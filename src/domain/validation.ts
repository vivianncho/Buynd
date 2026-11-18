/**
 * Server-side validation for adding items. Used by server actions; the
 * browser's HTML validation is a convenience only.
 */
import { z } from "zod";

export const CABINS = ["economy", "premium_economy", "business", "first"] as const;
export const CABIN_LABEL: Record<(typeof CABINS)[number], string> = {
  economy: "Economy",
  premium_economy: "Premium economy",
  business: "Business",
  first: "First",
};

const iata = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{3}$/, "Use a 3-letter airport code, e.g. CLT");

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date");

const DAY = 86_400_000;

export function flightInputSchema(today: Date = new Date()) {
  const todayStr = today.toISOString().slice(0, 10);
  const maxStr = new Date(today.getTime() + 330 * DAY).toISOString().slice(0, 10);
  return z
    .object({
      origin: iata,
      destination: iata,
      departureDate: isoDate,
      returnDate: z.union([isoDate, z.literal("")]).optional().transform((v) => v || undefined),
      passengers: z.coerce.number().int().min(1, "At least 1 passenger").max(9, "At most 9 passengers"),
      cabin: z.enum(CABINS),
      nonstopOnly: z
        .union([z.literal("on"), z.literal("true"), z.literal("")])
        .optional()
        .transform((v) => v === "on" || v === "true"),
      airline: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^([A-Z0-9]{2})?$/, "Use a 2-character airline code, e.g. AA")
        .optional()
        .transform((v) => v || undefined),
      trackingMode: z.enum(["cheapest_comparable", "exact_itinerary"]),
    })
    .superRefine((v, ctx) => {
      if (v.origin === v.destination)
        ctx.addIssue({ code: "custom", path: ["destination"], message: "Destination must differ from origin" });
      if (v.departureDate < todayStr)
        ctx.addIssue({ code: "custom", path: ["departureDate"], message: "Departure date is in the past" });
      if (v.departureDate > maxStr)
        ctx.addIssue({ code: "custom", path: ["departureDate"], message: "Airlines usually publish fares up to about 330 days ahead" });
      if (v.returnDate && v.returnDate < v.departureDate)
        ctx.addIssue({ code: "custom", path: ["returnDate"], message: "Return must be on or after departure" });
    });
}
export type FlightInput = z.infer<ReturnType<typeof flightInputSchema>>;

/** Search signature for cheapest-comparable tracking. */
export function flightSearchSignature(f: FlightInput): string {
  return [
    `${f.origin}-${f.destination}`,
    f.departureDate,
    f.returnDate ?? "OW",
    `PAX=${f.passengers}`,
    `CABIN=${f.cabin.toUpperCase()}`,
    `MAXSTOPS=${f.nonstopOnly ? 0 : "ANY"}`,
    `AIRLINE=${f.airline ?? "ANY"}`,
  ].join("|");
}

/* ----------------------------- Products ----------------------------- */

export type ParsedProductUrl =
  | { ok: true; retailer: "bestbuy"; sku: string; url: string }
  | { ok: false; reason: "invalid_url" | "unsupported_retailer" | "no_sku"; message: string };

const BESTBUY_HOSTS = new Set(["bestbuy.com", "www.bestbuy.com"]);

/**
 * Accepts a Best Buy product URL or a bare SKU. Supports the `skuId=` query
 * parameter and the `/<sku>.p` path form. Other retailers are rejected.
 */
export function parseProductUrl(raw: string): ParsedProductUrl {
  const input = raw.trim();
  if (/^\d{6,8}$/.test(input)) {
    return { ok: true, retailer: "bestbuy", sku: input, url: `https://www.bestbuy.com/site/${input}.p?skuId=${input}` };
  }
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(input) ? input : `https://${input}`);
  } catch {
    return { ok: false, reason: "invalid_url", message: "That doesn’t look like a valid link." };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:")
    return { ok: false, reason: "invalid_url", message: "Use an https:// product link." };
  const host = u.hostname.toLowerCase();
  if (!BESTBUY_HOSTS.has(host)) {
    const name = host.replace(/^www\./, "");
    return {
      ok: false,
      reason: "unsupported_retailer",
      message: `${name} isn’t supported yet. Buynd currently tracks Best Buy products only.`,
    };
  }
  const sku = u.searchParams.get("skuId") ?? /\/(\d{6,8})\.p(?:$|[/?])/.exec(u.pathname + "/")?.[1];
  if (!sku || !/^\d{6,8}$/.test(sku))
    return { ok: false, reason: "no_sku", message: "We couldn’t find a Best Buy SKU in this link. Paste the product page URL or the SKU number." };
  return { ok: true, retailer: "bestbuy", sku, url: `https://www.bestbuy.com/site/${sku}.p?skuId=${sku}` };
}

export const productInputSchema = z.object({
  productUrl: z.string().trim().min(1, "Paste a Best Buy product link or SKU").max(2000),
  productName: z.string().trim().max(120).optional().transform((v) => v || undefined),
  targetPrice: z
    .string()
    .trim()
    .optional()
    .transform((v) => v || undefined)
    .refine((v) => v === undefined || /^\d{1,6}(\.\d{1,2})?$/.test(v), "Enter a price like 799 or 799.99"),
});

export const targetPriceSchema = z
  .string()
  .trim()
  .refine((v) => v === "" || /^\d{1,6}(\.\d{1,2})?$/.test(v), "Enter a price like 799 or 799.99");
