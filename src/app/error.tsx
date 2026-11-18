"use client";

import { buttonClass } from "@/components/button";

export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="main" role="alert" className="mx-auto max-w-lg px-4 py-24">
      <h1 className="text-xl font-semibold">Something went wrong.</h1>
      <p className="mt-2 text-[15px] text-ink-muted">Try again in a moment.</p>
      <button type="button" onClick={reset} className={buttonClass("secondary", "mt-6")}>
        Try again
      </button>
    </main>
  );
}
