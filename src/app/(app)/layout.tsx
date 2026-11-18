import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { buttonClass } from "@/components/button";
import { requireUser } from "@/lib/auth/session";
import { demoModeEnabled } from "@/server/providers/registry";
import { signOutAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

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
          <span className="hidden max-w-[16rem] truncate text-ink-faint sm:inline" title={user.email}>
            {user.email}
          </span>
          <form action={signOutAction}>
            <button type="submit" className="text-ink-muted hover:text-ink">
              Sign out
            </button>
          </form>
        </div>
      </header>
      {demoModeEnabled() && (
        <p className="mt-4 rounded-md border border-caution/30 bg-caution-bg px-3 py-2 text-sm text-caution">
          <strong className="font-semibold">Demo mode.</strong> Prices on this site are generated demonstration data, not live
          retailer or airline prices. Real Best Buy and Duffel connections are not enabled yet.
        </p>
      )}
      <main id="main" className="py-10">
        {children}
      </main>
    </div>
  );
}
