import { redirect } from "next/navigation";
import { ButtonLink, buttonClass } from "@/components/button";
import { Wordmark } from "@/components/wordmark";
import { getSessionUser } from "@/lib/auth/session";
import { demoModeEnabled } from "@/server/providers/registry";
import { startDemoAction } from "./demo-actions";

export const dynamic = "force-dynamic";

/**
 * Illustrative rows explaining the concept. Rendered under an explicit
 * "Illustration" label; these are not prices and are never stored.
 */
const EXAMPLE = [
  { name: "Flight to Miami", kind: "Flight", change: "−23%", score: 94, label: "BUY", tone: "positive" },
  { name: "MacBook Air", kind: "Electronics", change: "−11%", score: 82, label: "GOOD PRICE", tone: "positive" },
  { name: "Noise-cancelling headphones", kind: "Electronics", change: "−2%", score: 58, label: "WATCH", tone: "caution" },
  { name: "Flight to Denver", kind: "Flight", change: "+8%", score: 31, label: "WAIT", tone: "negative" },
] as const;

const toneText = {
  positive: "text-positive",
  caution: "text-caution",
  negative: "text-negative",
} as const;

export default async function LandingPage({ searchParams }: { searchParams: Promise<{ demo?: string }> }) {
  if (await getSessionUser()) redirect("/buy-list");
  const demo = demoModeEnabled();
  const demoBusy = (await searchParams).demo === "busy";

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between">
        <Wordmark />
        <nav aria-label="Account" className="flex items-center gap-2">
          <ButtonLink href="/sign-in" variant="quiet">
            Sign in
          </ButtonLink>
        </nav>
      </header>

      <main id="main">
        <section className="grid gap-12 pb-16 pt-12 md:grid-cols-[1.1fr_1fr] md:gap-16 md:pt-20">
          <div>
            <h1 className="text-[2.25rem] font-semibold leading-[1.1] tracking-tight sm:text-5xl">
              Know what’s worth buying now.
            </h1>
            <p className="mt-5 max-w-md text-[17px] leading-relaxed text-ink-muted">
              Track the purchases you’re considering. See their price history,
              compare buying opportunities, and know what may be worth buying
              now versus waiting on.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <ButtonLink href="/sign-up">Create My Buy List</ButtonLink>
              {demo && (
                <form action={startDemoAction}>
                  <button type="submit" className={buttonClass("secondary")}>
                    Try the demo
                  </button>
                </form>
              )}
            </div>
            {demo && (
              <p className="mt-3 max-w-md text-sm text-ink-muted">
                The demo opens a temporary Buy List filled with labelled demonstration prices. No sign-up needed;
                it’s deleted after 24 hours.
              </p>
            )}
            {demoBusy && (
              <p role="alert" className="mt-3 max-w-md rounded-md bg-caution-bg px-3 py-2 text-sm text-caution">
                Too many demos were started recently. Please try again in a little while, or create a Buy List.
              </p>
            )}
            <p className="mt-4 text-sm text-ink-faint">
              Flights and Best Buy electronics to start.
            </p>
          </div>

          <figure aria-labelledby="example-caption" className="self-start">
            <div className="flex items-baseline justify-between border-b border-line pb-2">
              <span className="text-xs font-medium uppercase tracking-wider text-ink-muted">
                My Buy List
              </span>
              <span className="text-xs text-ink-faint">Illustration · not live prices</span>
            </div>
            <ol className="divide-y divide-line">
              {EXAMPLE.map((row, i) => (
                <li key={row.name} className="grid grid-cols-[1.25rem_1fr_auto] items-baseline gap-3 py-3">
                  <span className="num text-sm text-ink-faint">{i + 1}</span>
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium">{row.name}</p>
                    <p className="text-xs text-ink-faint">
                      {row.kind} · <span className="num">{row.change}</span> since tracking began
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="num text-[15px] font-medium">{row.score}</p>
                    <p className={`text-[11px] font-semibold tracking-wide ${toneText[row.tone]}`}>
                      {row.label}
                    </p>
                  </div>
                </li>
              ))}
            </ol>
            <figcaption id="example-caption" className="mt-3 text-sm text-ink-muted">
              Items are ranked by Buy Score, so the strongest opportunity is at the top.
            </figcaption>
          </figure>
        </section>

        <section aria-labelledby="how" className="border-t border-line py-14">
          <h2 id="how" className="text-sm font-medium uppercase tracking-wider text-ink-muted">
            How it works
          </h2>
          <dl className="mt-6 grid gap-8 sm:grid-cols-3">
            <div>
              <dt className="font-medium">Save what you’re considering</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-ink-muted">
                Add a flight search or a Best Buy product. We check its price on a
                schedule and keep every observation.
              </dd>
            </div>
            <div>
              <dt className="font-medium">See how today’s price compares</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-ink-muted">
                Each item gets a Buy Score from 0 to 100 based on its tracked
                average, tracked low and recent movement. Every point is explained.
              </dd>
            </div>
            <div>
              <dt className="font-medium">Decide what to buy first</dt>
              <dd className="mt-2 text-[15px] leading-relaxed text-ink-muted">
                Your Buy List is ranked, so you can see which purchase is the
                strongest opportunity and which may be worth waiting on.
              </dd>
            </div>
          </dl>
        </section>
      </main>

      <footer className="border-t border-line py-8 text-sm text-ink-faint">
        <p>
          Buynd describes prices it has observed. It does not predict prices, sell
          anything, or provide financial advice. Final prices may differ at checkout.
        </p>
      </footer>
    </div>
  );
}
