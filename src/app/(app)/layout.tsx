import Link from "next/link";
import { Wordmark } from "@/components/wordmark";
import { requireUser } from "@/lib/auth/session";
import { signOutAction } from "./actions";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();

  return (
    <div className="mx-auto max-w-5xl px-4 sm:px-6">
      <header className="flex h-16 items-center justify-between gap-4 border-b border-line">
        <div className="flex items-center gap-8">
          <Wordmark href="/buy-list" />
          <nav aria-label="Primary">
            <ul className="flex gap-6 text-sm">
              <li>
                <Link href="/buy-list" className="font-medium text-ink">
                  My Buy List
                </Link>
              </li>
            </ul>
          </nav>
        </div>
        <div className="flex items-center gap-3 text-sm">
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
      <main id="main" className="py-10">
        {children}
      </main>
    </div>
  );
}
