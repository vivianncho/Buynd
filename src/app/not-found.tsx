import Link from "next/link";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-24">
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="mt-2 text-[15px] text-ink-muted">
        This page doesn’t exist, or it belongs to another account.
      </p>
      <Link href="/" className="mt-6 inline-block text-sm font-medium underline underline-offset-2">
        Go to Buynd
      </Link>
    </main>
  );
}
