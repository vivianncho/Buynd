import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { buttonClass } from "@/components/button";
import { requireUser } from "@/lib/auth/session";
import { isDemoEmail } from "@/server/demo/demo";
import { demoModeEnabled } from "@/server/providers/registry";
import { endDemoAction } from "../demo-actions";
import { signOutAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const demoAccount = isDemoEmail(user.email);

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between gap-4 border-b border-line">
        <div className="flex items-center gap-6 sm:gap-8">
          <Wordmark href="/buy-list" />
          <nav aria-label="Primary">
            <ul className="flex gap-4 text-sm sm:gap-6">
              <li>
                <Link href="/buy-list" className="text-ink-muted hover:text-ink">
                  My Buy List
                </Link>
              </li>
              <li>
                <Link href="/movers" className="text-ink-muted hover:text-ink">
                  Movers
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/add" className={buttonClass("primary", "h-8 px-3")}>
            Add item
          </Link>
          {demoAccount ? (
            <form action={endDemoAction}>
              <button type="submit" className="text-ink-muted hover:text-ink">
                End demo
              </button>
            </form>
          ) : (
            <>
              <span className="hidden max-w-[16rem] truncate text-ink-faint sm:inline" title={user.email}>
                {user.email}
              </span>
              <form action={signOutAction}>
                <button type="submit" className="text-ink-muted hover:text-ink">
                  Sign out
                </button>
              </form>
            </>
          )}
        </div>
      </header>
      {demoModeEnabled() && (
        <p className="mt-4 rounded-md border border-caution/30 bg-caution-bg px-3 py-2 text-sm text-caution">
          <strong className="font-semibold">Demo mode.</strong> Prices on this site are generated demonstration data, not live
          retailer or airline prices.
        </p>
      )}
      {demoAccount && (
        <section aria-label="Demo guide" className="mt-3 border-b border-line pb-4 text-sm">
          <p className="font-medium">Guided demo</p>
          <ol className="mt-2 grid gap-x-6 gap-y-1.5 text-ink-muted sm:grid-cols-2">
            <li>
              1.{" "}
              <Link href="/buy-list" className="text-ink underline underline-offset-2">
                My Buy List
              </Link>{" "}
              ranks your items by Buy Score; the best opportunity is on top.
            </li>
            <li>2. Open any item to see its price chart and why it scored the way it did.</li>
            <li>
              3.{" "}
              <Link href="/movers" className="text-ink underline underline-offset-2">
                Movers
              </Link>{" "}
              shows the biggest drops and prices near their tracked lows.
            </li>
            <li>
              4.{" "}
              <Link href="/add" className="text-ink underline underline-offset-2">
                Add an item
              </Link>{" "}
              of your own: a flight or an electronic product.
            </li>
          </ol>
          <p className="mt-2 text-ink-faint">This temporary demo account is deleted after 24 hours or when you end the demo.</p>
        </section>
      )}
      <main id="main" className="py-10">
        {children}
      </main>
    </div>
  );
}
