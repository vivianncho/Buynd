"use client";

import { buttonClass } from "@/components/button";

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="max-w-lg">
      <h1 className="text-xl font-semibold">Something went wrong loading this page.</h1>
      <p className="mt-2 text-[15px] text-ink-muted">
        Your saved items and price history are not affected. Try again in a moment.
      </p>
      <button type="button" onClick={reset} className={buttonClass("secondary", "mt-6")}>
        Try again
      </button>
    </div>
  );
}
