"use client";

import { useActionState, useState } from "react";
import { addFlightAction, addProductAction, type FormState } from "@/app/(app)/items-actions";
import { CABINS, CABIN_LABEL } from "@/domain/validation";
import type { OfferChoice } from "@/domain/flights/types";
import { money } from "@/lib/format";
import { buttonClass } from "./button";
import { TestTag } from "./recommendation";

const input =
  "mt-1.5 block w-full rounded-md border border-line-strong bg-surface px-3 h-10 text-[15px] text-ink placeholder:text-ink-faint focus:border-ink focus:outline-none aria-[invalid=true]:border-negative";

function Field({
  name,
  label,
  hint,
  error,
  children,
}: {
  name: string;
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="text-sm font-medium">
        {label} {hint && <span className="font-normal text-ink-faint">{hint}</span>}
      </label>
      {children}
      {error && (
        <p id={`${name}-error`} className="mt-1 text-sm text-negative">
          {error}
        </p>
      )}
    </div>
  );
}

const err = (s: FormState, k: string) => s.fieldErrors?.[k];
const v = (s: FormState, k: string) => s.values?.[k] ?? "";
const a11y = (s: FormState, k: string) =>
  err(s, k) ? { "aria-invalid": true as const, "aria-describedby": `${k}-error` } : {};

/** "2027-01-20T14:42:00" → "Jan 20, 14:42" (local airport time, shown as given). */
function localTime(iso: string) {
  const [date, time = ""] = iso.split("T");
  const d = new Date(`${date}T00:00:00Z`);
  const day = Number.isNaN(d.getTime()) ? date : d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  return `${day}, ${time.slice(0, 5)}`;
}

function ItineraryPicker({ offers, origin, selected }: { offers: OfferChoice[]; origin?: "live" | "test"; selected?: string }) {
  return (
    <fieldset>
      <legend className="text-sm font-medium">Choose the itinerary to track</legend>
      <p className="mt-1 text-sm text-ink-muted">
        Current offers for this search, cheapest first. Times are local airport times. Prices change and offers expire.
        {origin === "test" && " Duffel test mode: these are sandbox fares, not real prices."}
      </p>
      <div className="mt-3 space-y-2">
        {offers.map((o, i) => (
          <label key={o.signature} className="flex gap-3 rounded-md border border-line-strong bg-surface p-3 text-sm has-[:checked]:border-ink">
            <input type="radio" name="itinerarySignature" value={o.signature} defaultChecked={selected ? selected === o.signature : i === 0} className="mt-1 accent-ink" />
            <span className="min-w-0 flex-1">
              <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                <span className="font-medium">{o.airline}</span>
                <span className="num font-semibold">
                  {money(o.totalMinor, o.currency)} {origin === "test" && <TestTag />}
                </span>
              </span>
              {o.slices.map((s, si) => (
                <span key={si} className="mt-1 block text-ink-muted">
                  {s.segments.map((g) => `${g.flight} ${g.origin} ${localTime(g.departingAt)} → ${g.destination} ${localTime(g.arrivingAt)}`).join(" · ")}
                </span>
              ))}
              <span className="mt-1 block text-ink-faint">
                {o.stops === 0 ? "Nonstop" : `${o.stops} stop${o.stops === 1 ? "" : "s"}`} ·{" "}
                {o.checkedBags === null ? "Checked bags unknown" : `${o.checkedBags} checked bag${o.checkedBags === 1 ? "" : "s"}`} ·{" "}
                {o.includesTaxes ? "Includes taxes" : "Taxes may not be included"}
              </span>
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

function FlightForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addFlightAction, {});
  const today = new Date().toISOString().slice(0, 10);
  return (
    <form action={action} className="space-y-5">
      <div className="grid grid-cols-2 gap-4">
        <Field name="origin" label="From" error={err(state, "origin")}>
          <input id="origin" name="origin" defaultValue={v(state, "origin")} required maxLength={3} placeholder="CLT" autoCapitalize="characters" className={`${input} uppercase`} {...a11y(state, "origin")} />
        </Field>
        <Field name="destination" label="To" error={err(state, "destination")}>
          <input id="destination" name="destination" defaultValue={v(state, "destination")} required maxLength={3} placeholder="MIA" autoCapitalize="characters" className={`${input} uppercase`} {...a11y(state, "destination")} />
        </Field>
        <Field name="departureDate" label="Departure" error={err(state, "departureDate")}>
          <input id="departureDate" name="departureDate" defaultValue={v(state, "departureDate")} type="date" required min={today} className={input} {...a11y(state, "departureDate")} />
        </Field>
        <Field name="returnDate" label="Return" hint="(optional)" error={err(state, "returnDate")}>
          <input id="returnDate" name="returnDate" defaultValue={v(state, "returnDate")} type="date" min={today} className={input} {...a11y(state, "returnDate")} />
        </Field>
        <Field name="passengers" label="Passengers" error={err(state, "passengers")}>
          <input id="passengers" name="passengers" type="number" min={1} max={9} defaultValue={v(state, "passengers") || 1} required className={input} {...a11y(state, "passengers")} />
        </Field>
        <Field name="cabin" label="Cabin" error={err(state, "cabin")}>
          <select id="cabin" name="cabin" defaultValue={v(state, "cabin") || "economy"} className={input}>
            {CABINS.map((c) => (
              <option key={c} value={c}>
                {CABIN_LABEL[c]}
              </option>
            ))}
          </select>
        </Field>
        <Field name="airline" label="Airline" hint="(optional code)" error={err(state, "airline")}>
          <input id="airline" name="airline" defaultValue={v(state, "airline")} maxLength={2} placeholder="AA" className={`${input} uppercase`} {...a11y(state, "airline")} />
        </Field>
        <div className="flex items-end pb-2">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="nonstopOnly" defaultChecked={v(state, "nonstopOnly") === "on"} className="h-4 w-4 accent-ink" /> Nonstop only
          </label>
        </div>
      </div>

      <fieldset>
        <legend className="text-sm font-medium">What should we track?</legend>
        <div className="mt-2 space-y-2">
          <label className="flex gap-3 rounded-md border border-line-strong bg-surface p-3 text-sm has-[:checked]:border-ink">
            <input type="radio" name="trackingMode" value="cheapest_comparable" defaultChecked={v(state, "trackingMode") !== "exact_itinerary"} className="mt-0.5 accent-ink" />
            <span>
              <span className="font-medium">Cheapest comparable trip</span>
              <span className="block text-ink-muted">The cheapest offer matching these dates, passengers, cabin and stops. The specific flights may change between checks.</span>
            </span>
          </label>
          <label className="flex gap-3 rounded-md border border-line-strong bg-surface p-3 text-sm has-[:checked]:border-ink">
            <input type="radio" name="trackingMode" value="exact_itinerary" defaultChecked={v(state, "trackingMode") === "exact_itinerary"} className="mt-0.5 accent-ink" />
            <span>
              <span className="font-medium">Exact itinerary</span>
              <span className="block text-ink-muted">One specific set of flights. If they stop being offered, we record that instead of switching to different flights.</span>
            </span>
          </label>
        </div>
      </fieldset>

      {state.offers && state.offers.length > 0 && (
        <ItineraryPicker offers={state.offers} origin={state.offersOrigin} selected={v(state, "itinerarySignature")} />
      )}

      {state.error && <p role="alert" className="rounded-md bg-negative-bg px-3 py-2 text-sm text-negative">{state.error}</p>}
      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? "Checking flights…" : state.offers?.length ? "Track this itinerary" : "Add flight to Buy List"}
      </button>
    </form>
  );
}

function ProductForm() {
  const [state, action, pending] = useActionState<FormState, FormData>(addProductAction, {});
  return (
    <form action={action} className="space-y-5">
      <Field name="productUrl" label="Best Buy product link or SKU" error={err(state, "productUrl")}>
        <input id="productUrl" name="productUrl" defaultValue={v(state, "productUrl")} required placeholder="https://www.bestbuy.com/site/…/6565837.p?skuId=6565837" className={input} {...a11y(state, "productUrl")} />
      </Field>
      <p className="-mt-3 text-sm text-ink-faint">Other retailers aren’t supported yet.</p>
      <Field name="productName" label="Product name" hint="(optional — used if we can’t read it from Best Buy)" error={err(state, "productName")}>
        <input id="productName" name="productName" defaultValue={v(state, "productName")} maxLength={120} placeholder="MacBook Air 13-inch" className={input} />
      </Field>
      <Field name="targetPrice" label="Target price" hint="(optional, USD)" error={err(state, "targetPrice")}>
        <input id="targetPrice" name="targetPrice" defaultValue={v(state, "targetPrice")} inputMode="decimal" placeholder="799" className={`${input} max-w-[10rem]`} {...a11y(state, "targetPrice")} />
      </Field>
      {state.error && <p role="alert" className="rounded-md bg-negative-bg px-3 py-2 text-sm text-negative">{state.error}</p>}
      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? "Adding and checking price…" : "Add product to Buy List"}
      </button>
    </form>
  );
}

export function AddItemForms() {
  const [kind, setKind] = useState<"flight" | "electronics" | null>(null);
  return (
    <>
      <div role="group" aria-label="Item type" className="grid grid-cols-2 gap-3 sm:max-w-md">
        {(
          [
            ["flight", "Flight"],
            ["electronics", "Electronic Product"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={`h-12 rounded-md border text-[15px] font-medium ${kind === k ? "border-ink bg-ink text-white" : "border-line-strong bg-surface hover:border-ink"}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-8 max-w-xl">
        {kind === "flight" && <FlightForm />}
        {kind === "electronics" && <ProductForm />}
      </div>
    </>
  );
}
