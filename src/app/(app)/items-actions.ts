"use server";
/**
 * Server actions for the Buy List. Every action resolves the user from the
 * session and passes that id to ownership-scoped queries. Input is validated
 * here with zod regardless of client-side validation.
 */
import { and, desc, eq, inArray } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { priceJobs, priceObservations, watchlistItems } from "@/lib/db/schema";
import { scheduleConfig } from "@/config/schedule";
import { parseDecimalToMinor } from "@/domain/money";
import {
  CABIN_LABEL,
  flightInputSchema,
  flightSearchSignature,
  parseProductUrl,
  productInputSchema,
  targetPriceSchema,
} from "@/domain/validation";
import { isItinerarySignature } from "@/domain/flights/signature";
import type { OfferChoice } from "@/domain/flights/types";
import { ProviderError } from "@/domain/providers/types";
import { createBuyListRepository } from "@/server/buy-list/repository";
import { itineraryChoices, MAX_CHOICES, toChoice } from "@/server/flights/offers";
import { backfillDemoHistory, refreshItem } from "@/server/prices/refresh";
import { itineraryMetadata } from "@/server/providers/duffel/provider";
import { originFor, providerKeyFor } from "@/server/providers/registry";

export type FormState = {
  error?: string;
  fieldErrors?: Record<string, string>;
  values?: Record<string, string>;
  /** Exact-itinerary step: itineraries to choose from (server-derived). */
  offers?: OfferChoice[];
  offersOrigin?: "live" | "test";
};

const echo = (form: FormData) => Object.fromEntries([...form.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")).map(([k, v]) => [k, String(v).slice(0, 2000)]));

function fieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const i of issues) out[String(i.path[0] ?? "form")] ??= i.message;
  return out;
}

async function afterCreate(itemId: string, userId: string) {
  const db = getDb();
  const item = await createBuyListRepository(db).get(userId, itemId);
  if (!item) return;
  if (item.origin === "demo") await backfillDemoHistory(db, item);
  await refreshItem(db, item, `initial:${item.id}`);
}

export async function addFlightAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = flightInputSchema().safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: echo(form) };
  const f = parsed.data;
  const provider = providerKeyFor("flight");
  const origin = originFor(provider);
  let name = `${f.origin} → ${f.destination}${f.returnDate ? " round trip" : ""}`;
  let itemSignature = flightSearchSignature(f);
  let itinerary: ReturnType<typeof itineraryMetadata> | undefined;

  // Exact itinerary with a real provider: search, let the user pick one
  // itinerary, then save that itinerary's signature. In demo mode the
  // search signature is used instead (no real itineraries exist).
  if (f.trackingMode === "exact_itinerary" && provider === "duffel") {
    let found: Awaited<ReturnType<typeof itineraryChoices>>;
    try {
      found = await itineraryChoices(getDb(), f);
    } catch (err) {
      const message = err instanceof ProviderError ? err.safeMessage : "The flight search failed.";
      return { error: `We couldn’t search flights right now. ${message}`, values: echo(form) };
    }
    const offersOrigin = found.mode;
    const choices = found.offers.slice(0, MAX_CHOICES).map(toChoice);
    if (choices.length === 0)
      return { error: "No flights currently match these dates, passengers, cabin and stops. Try other dates or allow stops.", values: echo(form) };
    const picked = form.get("itinerarySignature");
    if (!isItinerarySignature(picked)) {
      return { offers: choices, offersOrigin, values: echo(form), ...(picked ? { error: "Choose one of the itineraries below." } : {}) };
    }
    const offer = found.offers.find((o) => o.signature === picked);
    if (!offer)
      return { offers: choices, offersOrigin, values: echo(form), error: "That itinerary is no longer offered for this search. Choose another one." };
    itemSignature = offer.signature;
    itinerary = itineraryMetadata(offer);
    name = `${name} · ${offer.slices[0].segments.map((g) => `${g.marketingCarrier} ${g.flightNumber}`).join(", ")}`;
  }

  const item = await createBuyListRepository(getDb()).create(user.id, {
    category: "flight",
    trackingMode: f.trackingMode,
    name,
    provider,
    itemSignature,
    currency: "USD",
    metadata: { ...f, cabinLabel: CABIN_LABEL[f.cabin], ...(itinerary ? { itinerary } : {}) },
    origin,
  });
  await afterCreate(item.id, user.id);
  revalidatePath("/buy-list");
  redirect(`/items/${item.id}`);
}

export async function addProductAction(_: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = productInputSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { fieldErrors: fieldErrors(parsed.error.issues), values: echo(form) };
  const url = parseProductUrl(parsed.data.productUrl);
  if (!url.ok) return { fieldErrors: { productUrl: url.message }, values: echo(form) };
  const provider = providerKeyFor("electronics");
  const item = await createBuyListRepository(getDb()).create(user.id, {
    category: "electronics",
    trackingMode: "exact_product",
    name: parsed.data.productName ?? `Best Buy SKU ${url.sku}`,
    provider,
    externalId: url.sku,
    itemSignature: `bestbuy:${url.sku}:new`,
    sourceUrl: url.url,
    targetPriceMinor: parsed.data.targetPrice ? parseDecimalToMinor(parsed.data.targetPrice, "USD") : null,
    currency: "USD",
    metadata: { retailer: "Best Buy", sku: url.sku, condition: "new" },
    origin: originFor(provider),
  });
  await afterCreate(item.id, user.id);
  revalidatePath("/buy-list");
  redirect(`/items/${item.id}`);
}

export async function setActiveAction(itemId: string, active: boolean) {
  const user = await requireUser();
  await createBuyListRepository(getDb()).setActive(user.id, itemId, active);
  revalidatePath(`/items/${itemId}`);
  revalidatePath("/buy-list");
}

export async function deleteItemAction(itemId: string) {
  const user = await requireUser();
  await createBuyListRepository(getDb()).remove(user.id, itemId);
  revalidatePath("/buy-list");
  redirect("/buy-list?deleted=1");
}

export async function updateTargetPriceAction(itemId: string, _: FormState, form: FormData): Promise<FormState> {
  const user = await requireUser();
  const parsed = targetPriceSchema.safeParse(form.get("targetPrice") ?? "");
  if (!parsed.success) return { fieldErrors: { targetPrice: parsed.error.issues[0].message } };
  const minor = parsed.data === "" ? null : parseDecimalToMinor(parsed.data, "USD");
  await getDb()
    .update(watchlistItems)
    .set({ targetPriceMinor: minor })
    .where(and(eq(watchlistItems.id, itemId), eq(watchlistItems.userId, user.id)));
  revalidatePath(`/items/${itemId}`);
  return {};
}

/**
 * Manual refresh: allowed only when the latest observation is old enough,
 * no job is open for the item, and the per-user hourly budget is not spent.
 */
export async function refreshNowAction(itemId: string): Promise<FormState> {
  const user = await requireUser();
  const db = getDb();
  const item = await createBuyListRepository(db).get(user.id, itemId);
  if (!item) return { error: "Item not found." };
  if (!item.active) return { error: "Tracking is paused for this item." };
  const now = Date.now();
  const { minObservationAgeMs, perUserMaxPerHour } = scheduleConfig.manualRefresh;

  const [latest] = await db
    .select({ observedAt: priceObservations.observedAt })
    .from(priceObservations)
    .where(eq(priceObservations.watchlistItemId, itemId))
    .orderBy(desc(priceObservations.observedAt))
    .limit(1);
  if (latest && now - latest.observedAt.getTime() < minObservationAgeMs) {
    const at = new Date(latest.observedAt.getTime() + minObservationAgeMs);
    return { error: `Checked recently. You can refresh again after ${at.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.` };
  }
  const open = await db
    .select({ id: priceJobs.id })
    .from(priceJobs)
    .where(and(eq(priceJobs.watchlistItemId, itemId), inArray(priceJobs.status, ["pending", "processing", "retry_scheduled"])))
    .limit(1);
  if (open.length) return { error: "A scheduled check for this item is already in progress." };

  const userItemIds = (await createBuyListRepository(db).list(user.id)).map((i) => i.id);
  const recentManual = await db
    .select({ id: priceObservations.id, key: priceObservations.dedupeKey, at: priceObservations.createdAt })
    .from(priceObservations)
    .where(inArray(priceObservations.watchlistItemId, userItemIds));
  const lastHour = recentManual.filter((r) => r.key.startsWith("manual:") && now - r.at.getTime() < 3_600_000).length;
  if (lastHour >= perUserMaxPerHour) return { error: "You’ve reached the manual refresh limit for this hour." };

  const bucket = Math.floor(now / minObservationAgeMs);
  const r = await refreshItem(db, item, `manual:${item.id}:${bucket}`);
  revalidatePath(`/items/${itemId}`);
  revalidatePath("/buy-list");
  return r.ok ? {} : { error: `We couldn’t refresh this price. ${r.message} Your previous price history is still available.` };
}
