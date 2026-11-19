import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { DeleteItem, RefreshButton, TargetPriceForm, TrackingToggle } from "@/components/item-controls";
import { PriceChart } from "@/components/price-chart";
import { DemoTag, TestTag } from "@/components/recommendation";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { RECOMMENDATION, dateTime, money, moveTone, relativeTime, shortDate, signedMoney, signedPct, toneText } from "@/lib/format";
import type { ScoreBreakdown } from "@/domain/scoring/types";
import { getItemDetail } from "@/server/buy-list/views";

export const metadata: Metadata = { title: "Item" };

const BREAKDOWN: { key: keyof ScoreBreakdown; label: string; max: number }[] = [
  { key: "averageComparison", label: "Price vs. 30-day average", max: 35 },
  { key: "trackedLowDistance", label: "Distance from tracked low", max: 30 },
  { key: "recentDirection", label: "Recent price movement", max: 20 },
  { key: "dataConfidence", label: "Data confidence", max: 15 },
];

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-ink-faint">{label}</dt>
      <dd className={`num mt-0.5 text-[17px] font-medium ${tone ?? ""}`}>{value}</dd>
    </div>
  );
}

export default async function ItemPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const d = await getItemDetail(getDb(), user.id, id);
  if (!d) notFound();
  const { item, stats: s, score, previousScore, latest } = d;
  const meta = item.metadata as Record<string, string | number | boolean | undefined>;
  const rec = score ? RECOMMENDATION[score.recommendation] : null;
  const breakdown = score?.scoreBreakdown as ScoreBreakdown | undefined;
  const offerExpired = latest?.offerExpiresAt ? latest.offerExpiresAt < new Date() : false;
  type Itin = { airline?: string; slices: { segments: { flight: string; origin: string; destination: string; departingAt: string }[] }[] };
  const asItin = (x: unknown): Itin | undefined => (x && typeof x === "object" && Array.isArray((x as Itin).slices) ? (x as Itin) : undefined);
  // Exact itinerary: the flights chosen at add time. Cheapest: the flights behind the latest price.
  const itinerary =
    item.trackingMode === "exact_itinerary" ? asItin((item.metadata as { itinerary?: unknown }).itinerary) : asItin(latest?.sourceMetadata);

  return (
    <article>
      <Link href="/buy-list" className="text-sm text-ink-muted hover:text-ink">
        ← My Buy List
      </Link>
      <header className="mt-4">
        <p className="text-xs uppercase tracking-wider text-ink-faint">
          {item.category === "flight" ? "Flight" : "Electronics"} ·{" "}
          {item.origin === "demo" ? (
            <DemoTag />
          ) : (
            <>
              {d.sourceName} {item.origin === "test" && <TestTag />}
            </>
          )}
        </p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{item.name}</h1>
        {item.category === "flight" && (
          <p className="mt-1 text-[15px] text-ink-muted">
            {meta.departureDate as string}
            {meta.returnDate ? ` – ${meta.returnDate}` : " · one way"} · {meta.passengers} passenger{meta.passengers === 1 ? "" : "s"} ·{" "}
            {meta.cabinLabel as string}
            {meta.nonstopOnly ? " · nonstop" : ""}
            {meta.airline ? ` · ${meta.airline}` : ""} ·{" "}
            {item.trackingMode === "exact_itinerary" ? "Exact itinerary" : "Cheapest comparable trip"}
          </p>
        )}
        {item.category === "flight" && itinerary && (
          <p className="mt-1 text-sm text-ink-muted">
            {item.trackingMode === "exact_itinerary" ? "Tracking: " : "Latest cheapest trip: "}
            {itinerary.slices.map((s) => s.segments.map((g) => `${g.flight} ${g.origin}–${g.destination} ${g.departingAt.replace("T", " ").slice(0, 16)}`).join(", ")).join(" · ")}
            {itinerary.airline ? ` (${itinerary.airline})` : ""}. Times are local airport times.
          </p>
        )}
        {item.origin === "test" && (
          <p className="mt-2 rounded-md bg-caution-bg px-3 py-2 text-sm text-caution">
            Duffel test mode: prices come from Duffel’s sandbox and are not real fares.
          </p>
        )}
        {item.category === "electronics" && (
          <p className="mt-1 text-[15px] text-ink-muted">
            SKU {meta.sku as string} · New condition
            {item.sourceUrl && item.origin !== "demo" && (
              <>
                {" · "}
                <a href={item.sourceUrl} rel="noopener noreferrer" target="_blank" className="underline underline-offset-2">
                  View at Best Buy
                </a>
              </>
            )}
          </p>
        )}
      </header>

      {!item.active && (
        <p className="mt-4 rounded-md bg-caution-bg px-3 py-2 text-sm text-caution">Tracking is paused. No new prices are being collected.</p>
      )}
      {d.stale && s && (
        <p className="mt-4 rounded-md bg-caution-bg px-3 py-2 text-sm text-caution">
          This price may be out of date. Last successful check: {relativeTime(s.lastObservedAt)}.
        </p>
      )}
      {item.lastErrorCode && (
        <div role="status" className="mt-4 rounded-md bg-negative-bg px-3 py-2 text-sm text-negative">
          <p className="font-medium">We couldn’t refresh this price.</p>
          <p>
            {item.lastErrorCode === "NOT_CONFIGURED"
              ? `${d.sourceName} price retrieval isn’t connected or configured in this deployment. No price has been invented.`
              : item.lastErrorCode === "ITINERARY_CHANGED"
                ? "This exact itinerary isn’t currently offered. No price was recorded, and we haven’t switched to different flights."
                : item.lastErrorCode === "NO_MATCHING_OFFER"
                  ? "No offer currently matches this trip. No price was recorded."
                  : item.lastErrorCode === "RATE_LIMITED"
                    ? "Flight searches are temporarily limited. We’ll try again later."
                    : null}{" "}
            {item.lastErrorCode === "NOT_CONFIGURED"
              ? null
              : s
                ? `Last successful check: ${relativeTime(s.lastObservedAt)}. Your previous price history is still available.`
                : "No price has been retrieved yet."}
          </p>
        </div>
      )}

      {!s ? (
        <section className="mt-10 border-t border-line pt-8">
          <h2 className="text-lg font-medium">No price yet</h2>
          <p className="mt-2 text-[15px] text-ink-muted">This item is saved. A price will appear after the first successful check.</p>
        </section>
      ) : (
        <>
          <section aria-label="Current price" className="mt-8 grid gap-8 md:grid-cols-[1fr_16rem]">
            <div>
              <p className="text-xs uppercase tracking-wider text-ink-faint">Current price</p>
              <p className="num text-5xl font-semibold tracking-tight">{money(s.currentPrice, s.currency)}</p>
              <p className={`num mt-1 text-[15px] ${toneText[moveTone(s.changeSinceStartPct)]}`}>
                {s.observationCount > 1
                  ? `${signedMoney(s.changeSinceStart, s.currency)}, or ${signedPct(s.changeSinceStartPct)}, since tracking began`
                  : "First observation"}
              </p>
              <p className="mt-2 text-sm text-ink-muted">
                {s.currency} · Last checked {relativeTime(s.lastObservedAt)} ({dateTime(s.lastObservedAt)})
                {item.active && item.nextCheckAt && <> · Next scheduled check around {dateTime(item.nextCheckAt)}</>}
              </p>
              {item.category === "flight" && latest && (
                <p className="mt-1 text-sm text-ink-muted">
                  {latest.priceIncludesTaxes ? "Includes known taxes and fees." : "Taxes and fees may not be included."}{" "}
                  {offerExpired
                    ? "The offer behind this price has expired; it is a historical price, not a bookable fare."
                    : latest.offerExpiresAt
                      ? `Offer expires ${dateTime(latest.offerExpiresAt)}.`
                      : ""}{" "}
                  Final price may differ at checkout.
                </p>
              )}
            </div>
            {score && rec && (
              <div className="md:border-l md:border-line md:pl-6">
                <p className="text-xs uppercase tracking-wider text-ink-faint">Buy Score</p>
                <p className="num text-3xl font-semibold">
                  {score.recommendation === "INSUFFICIENT_DATA" ? "—" : score.score}
                  <span className="text-base font-normal text-ink-faint">/100</span>
                </p>
                <p className={`text-sm font-semibold ${toneText[rec.tone]}`}>{rec.headline.toUpperCase()}</p>
                <p className="mt-2 text-sm text-ink-muted">{score.explanation}</p>
                {previousScore && previousScore.score !== score.score && (
                  <p className="mt-2 text-sm">
                    Buy Score changed: <span className="num">{previousScore.score} → {score.score}</span>
                  </p>
                )}
              </div>
            )}
          </section>

          <section aria-labelledby="history" className="mt-10">
            <h2 id="history" className="mb-3 text-sm font-medium">
              Price history
            </h2>
            <PriceChart
              points={d.observations.filter((o) => !o.flaggedAnomaly && o.currency === s.currency).map((o) => ({ t: o.observedAt.getTime(), p: o.priceMinor }))}
              lowMinor={s.observationCount > 1 ? s.trackedLow : undefined}
            />
          </section>

          <dl className="mt-8 grid grid-cols-2 gap-x-6 gap-y-5 border-y border-line py-6 sm:grid-cols-4">
            <Stat label="Tracked low" value={money(s.trackedLow, s.currency)} />
            <Stat label="Tracked high" value={money(s.trackedHigh, s.currency)} />
            <Stat label="7-day average" value={s.sevenDayAverage ? money(s.sevenDayAverage, s.currency) : "—"} />
            <Stat label="30-day average" value={s.thirtyDayAverage ? money(s.thirtyDayAverage, s.currency) : "—"} />
            <Stat label="Change vs. 7 days ago" value={signedPct(s.recentChangePct)} tone={toneText[moveTone(s.recentChangePct)]} />
            <Stat label="Tracking since" value={shortDate(s.trackingStartedAt)} />
            <Stat label="Observations" value={String(s.observationCount)} />
            <Stat label="Price source" value={d.sourceName} />
          </dl>

          {score && breakdown && (
            <section aria-labelledby="why" className="mt-8 max-w-md">
              <h2 id="why" className="text-sm font-medium">
                Why this score?
              </h2>
              <table className="mt-3 w-full text-[15px]">
                <tbody className="divide-y divide-line">
                  {BREAKDOWN.map((b) => (
                    <tr key={b.key}>
                      <th scope="row" className="py-2 text-left font-normal text-ink-muted">
                        {b.label}
                      </th>
                      <td className="num py-2 text-right">
                        +{breakdown[b.key]} <span className="text-ink-faint">/ {b.max}</span>
                      </td>
                    </tr>
                  ))}
                  <tr>
                    <th scope="row" className="py-2 text-left font-medium">
                      Total
                    </th>
                    <td className="num py-2 text-right font-medium">{score.score}/100</td>
                  </tr>
                </tbody>
              </table>
              <p className="mt-3 text-sm text-ink-faint">
                Data confidence: <span className="capitalize">{score.confidence}</span>. The score compares the current price with prices
                Buynd has observed. It does not predict future prices.
              </p>
            </section>
          )}
        </>
      )}

      <section aria-labelledby="manage" className="mt-12 border-t border-line pt-8">
        <h2 id="manage" className="text-sm font-medium">
          Manage
        </h2>
        <div className="mt-4 flex flex-wrap items-start gap-3">
          <RefreshButton itemId={item.id} disabled={!item.active} />
          <TrackingToggle itemId={item.id} active={item.active} />
        </div>
        {item.category === "electronics" && (
          <div className="mt-6">
            <TargetPriceForm itemId={item.id} current={item.targetPriceMinor ? (item.targetPriceMinor / 100).toFixed(2) : ""} />
            {item.targetPriceMinor && s && (
              <p className="mt-2 text-sm text-ink-muted">
                {s.currentPrice <= item.targetPriceMinor
                  ? "The current price is at or below your target."
                  : `${money(s.currentPrice - item.targetPriceMinor)} above your target.`}
              </p>
            )}
          </div>
        )}
        <div className="mt-8">
          <DeleteItem itemId={item.id} name={item.name} />
        </div>
      </section>
    </article>
  );
}
