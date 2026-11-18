import { redirect } from "next/navigation";
import { Wordmark } from "@/components/wordmark";
import { getSessionUser } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getSessionUser()) redirect("/buy-list");
  return (
    <div className="mx-auto max-w-sm px-4">
      <header className="flex h-16 items-center">
        <Wordmark />
      </header>
      <main id="main" className="pb-16 pt-10">
        {children}
      </main>
    </div>
  );
}
