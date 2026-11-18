import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { createBuyListRepository } from "@/server/buy-list/repository";

export const metadata: Metadata = { title: "My Buy List" };

export default async function BuyListPage() {
  const user = await requireUser();
  const items = await createBuyListRepository(getDb()).list(user.id);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">My Buy List</h1>
      <p className="mt-1 text-[15px] text-ink-muted">
        Know what’s worth buying now and what’s worth waiting for.
      </p>

      {items.length === 0 ? (
        <section aria-labelledby="empty" className="mt-12 max-w-lg border-t border-line pt-8">
          <h2 id="empty" className="text-lg font-medium">
            Your Buy List is empty.
          </h2>
          <p className="mt-2 text-[15px] leading-relaxed text-ink-muted">
            Add something you’re considering buying. We’ll begin tracking its price
            and build its history over time.
          </p>
          <p className="mt-6 text-sm text-ink-faint">
            Adding flights and Best Buy products is the next feature being built.
          </p>
        </section>
      ) : (
        <ul className="mt-8 divide-y divide-line border-y border-line">
          {items.map((item) => (
            <li key={item.id} className="py-3 text-[15px]">
              {item.name}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
