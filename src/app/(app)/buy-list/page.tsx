import type { Metadata } from "next";
import Link from "next/link";
import { ButtonLink } from "@/components/button";
import { DemoTag, RecommendationLabel } from "@/components/recommendation";
import { Sparkline } from "@/components/sparkline";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { RECOMMENDATION, money, moveTone, relativeTime, shortDate, signedMoney, signedPct, toneText } from "@/lib/format";
import { SORTS, getBuyListViews, rankViews, sortViews, type ItemView, type SortKey } from "@/server/buy-list/views";

export const metadata: Metadata = { title: "My Buy List" };

function ChangeText({ v }: { v: ItemView }) {
  if (!v.stats || v.stats.observationCount < 2) return <span className="text-ink-faint">First observation</span>;
  const tone = moveTone(v.stats.changeSinceStartPct);
  return (
    <span className={`num ${toneText[tone]}`}>
      {signedMoney(v.stats.changeSinceStart, v.stats.currency)} ({signedPct(v.stats.changeSinceStartPct)})
    </span>
  );
}

function BestOpportunity({ v }: { v: ItemView }) {
  const s = v.stats!;
  const r = RECOMMENDATION[v.score!.recommendation];
  return (
    <section aria-labelledby="best" className="mt-8 border-y border-line py-6">
      <h2 id="best" className="text-xs font-medium uppercase tracking-wider text-ink-muted">
        Best opportunity right now
      </h2>
      <div className="mt-3 grid gap-6 md:grid-cols-[1fr_auto]">
        <div>
          <Link href={`/items/${v.item.id}`} className="text-lg font-medium hover:underline">
            {v.item.name}
          </Link>{" "}
          {v.item.origin === "demo" && <DemoTag />}
          <p className="num mt-1 text-4xl font-semibold tracking-tight">{money(s.currentPrice, s.currency)}</p>
          <p className="mt-1 text-[15px]">
            <span className={toneText[moveTone(s.changeSinceStartPct)]}>
              {s.changeSinceStart < 0 ? "Down" : s.changeSinceStart > 0 ? "Up" : "No change"}
              {s.changeSinceStart !== 0 && (
                <span className="num">
                  {" "}
                  {money(Math.abs(s.changeSinceStart), s.currency)}, or {Math.abs(s.changeSinceStartPct).toFixed(1)}%,
                </span>
              )}
            </span>{" "}
            <span className="text-ink-muted">since tracking began</span>
          </p>
          <p className="mt-3 max-w-xl text-[15px] text-ink-muted">{v.score!.explanation}</p>
        </div>
        <div className="md:text-right">
          <p className="num text-2xl font-semibold">
            {v.score!.score}
            <span className="text-base font-normal text-ink-faint">/100</span>
          </p>
          <p className={`text-sm font-semibold ${toneText[r.tone]}`}>{r.headline.toUpperCase()}</p>
          <dl className="mt-3 grid grid-cols-[auto_auto] justify-start gap-x-3 gap-y-0.5 text-xs text-ink-faint md:justify-end">
            <dt>Last checked</dt>
            <dd className="num">{relativeTime(s.lastObservedAt)}</dd>
            <dt>Source</dt>
            <dd>{v.sourceName}</dd>
            <dt>Tracking since</dt>
            <dd className="num">{shortDate(s.trackingStartedAt)}</dd>
            <dt>Observations</dt>
            <dd className="num">{s.observationCount}</dd>
            <dt>Data confidence</dt>
            <dd className="capitalize">{v.score!.confidence}</dd>
          </dl>
        </div>
      </div>
    </section>
  );
}

export default async function BuyListPage({ searchParams }: { searchParams: Promise<{ sort?: string; deleted?: string }> }) {
  const user = await requireUser();
  const sp = await searchParams;
  const sort: SortKey = sp.sort && sp.sort in SORTS ? (sp.sort as SortKey) : "score";
  const views = await getBuyListViews(getDb(), user.id);
  const ranked = rankViews(views);
  const best = ranked.find((v) => v.item.active && v.score && v.score.recommendation !== "INSUFFICIENT_DATA" && v.stats);
  const rows = sortViews(views, sort);
  const scoreRank = new Map(ranked.filter((v) => v.item.active).map((v, i) => [v.item.id, i + 1]));

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">My Buy List</h1>
      <p className="mt-1 text-[15px] text-ink-muted">Know what’s worth buying now and what’s worth waiting for.</p>
      {sp.deleted && (
        <p role="status" className="mt-4 text-sm text-ink-muted">
          Item deleted. Its price history was removed.
        </p>
      )}

      {views.length === 0 ? (
        <section aria-labelledby="empty" className="mt-12 max-w-lg border-t border-line pt-8">
          <h2 id="empty" className="text-lg font-medium">
            Your Buy List is empty.
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
            Add something you’re considering buying. We’ll begin tracking its price and build its history over time.
          </p>
          <div className="mt-6">
            <ButtonLink href="/add">Add to Buy List</ButtonLink>
          </div>
        </section>
      ) : (
        <>
          {best && <BestOpportunity v={best} />}

          <div className="mt-10 flex flex-wrap items-baseline justify-between gap-3">
            <h2 className="text-sm font-medium">
              {views.filter((v) => v.item.active).length} tracked item{views.length === 1 ? "" : "s"}
            </h2>
            <nav aria-label="Sort" className="flex flex-wrap gap-1 text-sm">
              <span className="mr-1 text-ink-faint">Sort by</span>
              {(Object.keys(SORTS) as SortKey[]).map((k) => (
                <Link
                  key={k}
                  href={k === "score" ? "/buy-list" : `/buy-list?sort=${k}`}
                  aria-current={sort === k ? "true" : undefined}
                  className={`rounded px-2 py-0.5 ${sort === k ? "bg-ink text-white" : "text-ink-muted hover:bg-line/60"}`}
                >
                  {SORTS[k]}
                </Link>
              ))}
            </nav>
          </div>

          <ol className="mt-3 divide-y divide-line border-y border-line">
            {rows.map((v) => {
              const rank = scoreRank.get(v.item.id);
              return (
                <li key={v.item.id} className={v.item.active ? "" : "opacity-60"}>
                  <Link
                    href={`/items/${v.item.id}`}
                    className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-x-3 gap-y-1 py-4 hover:bg-surface sm:grid-cols-[1.5rem_1fr_7rem_6rem_7rem]"
                  >
                    <span className="num text-sm text-ink-faint">{v.item.active && rank ? rank : "–"}</span>
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {v.item.name} {v.item.origin === "demo" && <DemoTag />}
                      </p>
                      <p className="text-xs text-ink-faint">
                        {v.item.category === "flight" ? "Flight" : "Electronics"}
                        {" · "}
                        {v.stats ? `checked ${relativeTime(v.stats.lastObservedAt)}` : "No price yet"}
                        {!v.item.active && " · Tracking paused"}
                        {v.stale && <span className="text-caution"> · Price may be out of date</span>}
                        {v.item.lastErrorCode && !v.stats && <span className="text-negative"> · Price unavailable</span>}
                      </p>
                    </div>
                    <div className="text-right sm:order-none">
                      <p className="num font-medium">{v.stats ? money(v.stats.currentPrice, v.stats.currency) : "—"}</p>
                      <p className="text-xs">{v.stats ? <ChangeText v={v} /> : <span className="text-ink-faint">USD</span>}</p>
                    </div>
                    <div className="col-start-2 sm:col-start-auto">
                      <Sparkline values={v.spark} label={`30-day trend for ${v.item.name}`} />
                    </div>
                    <div className="col-start-3 row-start-2 text-right sm:col-start-auto sm:row-start-auto">
                      {v.score ? (
                        <>
                          <p className="num font-medium">{v.score.recommendation === "INSUFFICIENT_DATA" ? "—" : v.score.score}</p>
                          <RecommendationLabel value={v.score.recommendation} />
                        </>
                      ) : (
                        <span className="text-xs text-ink-faint">No score</span>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ol>
          <p className="mt-3 text-xs text-ink-faint">
            Ranked by Buy Score. Items with limited history or paused tracking are listed after ranked items.
          </p>
        </>
      )}
    </>
  );
}
