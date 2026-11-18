import type { Metadata } from "next";
import Link from "next/link";
import { DemoTag, RecommendationLabel } from "@/components/recommendation";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { money, moveTone, signedPct, toneText } from "@/lib/format";
import { computeMovers } from "@/server/buy-list/movers";
import { getBuyListViews, type ItemView } from "@/server/buy-list/views";

export const metadata: Metadata = { title: "Movers" };

function Section({ title, empty, items, detail }: { title: string; empty: string; items: ItemView[]; detail: (v: ItemView) => React.ReactNode }) {
  return (
    <section aria-label={title}>
      <h2 className="border-b border-line pb-2 text-xs font-medium uppercase tracking-wider text-ink-muted">{title}</h2>
      {items.length === 0 ? (
        <p className="py-4 text-sm text-ink-faint">{empty}</p>
      ) : (
        <ul className="divide-y divide-line">
          {items.map((v) => (
            <li key={v.item.id}>
              <Link href={`/items/${v.item.id}`} className="flex items-baseline justify-between gap-3 py-3 hover:bg-surface">
                <span className="min-w-0">
                  <span className="block truncate font-medium">
                    {v.item.name} {v.item.origin === "demo" && <DemoTag />}
                  </span>
                  <span className="num text-sm">{money(v.stats!.currentPrice, v.stats!.currency)}</span>
                </span>
                <span className="shrink-0 text-right text-sm">{detail(v)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default async function MoversPage() {
  const user = await requireUser();
  const views = await getBuyListViews(getDb(), user.id);
  const m = computeMovers(views);
  const none = Object.values(m).every((l) => l.length === 0);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Movers</h1>
      <p className="mt-1 text-[15px] text-ink-muted">Price movement across the items you track. Not a scan of the wider market.</p>
      {none ? (
        <p className="mt-10 max-w-lg border-t border-line pt-8 text-[15px] text-ink-muted">
          No movers yet. Movers appear once your tracked items have at least two price checks.
        </p>
      ) : (
        <div className="mt-8 grid gap-10 md:grid-cols-2">
          <Section
            title="Biggest drops"
            empty="No tracked item has dropped since tracking began."
            items={m.biggestDrops}
            detail={(v) => <span className={`num ${toneText[moveTone(v.stats!.changeSinceStartPct)]}`}>Down {signedPct(v.stats!.changeSinceStartPct).slice(1)}</span>}
          />
          <Section
            title="Near tracked lows"
            empty="Nothing is within 5% of its tracked low."
            items={m.nearLows}
            detail={(v) => <span className="num text-ink-muted">{v.stats!.pctAboveTrackedLow < 0.05 ? "At tracked low" : `${v.stats!.pctAboveTrackedLow.toFixed(1)}% above low`}</span>}
          />
          <Section
            title="Best Buy Scores"
            empty="No items have enough history for a score yet."
            items={m.bestScores}
            detail={(v) => (
              <>
                <span className="num block font-medium">{v.score!.score}</span>
                <RecommendationLabel value={v.score!.recommendation} />
              </>
            )}
          />
          <Section
            title="Recently improved"
            empty="No Buy Score has improved since its previous check."
            items={m.recentlyImproved}
            detail={(v) => <span className="num text-positive">{v.previousScore!.score} → {v.score!.score}</span>}
          />
        </div>
      )}
    </>
  );
}
