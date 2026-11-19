import type { Recommendation } from "@/domain/scoring/types";
import { RECOMMENDATION, toneText } from "@/lib/format";

export function RecommendationLabel({ value, className = "" }: { value: Recommendation; className?: string }) {
  const r = RECOMMENDATION[value];
  return <span className={`text-[11px] font-semibold tracking-wide ${toneText[r.tone]} ${className}`}>{r.label}</span>;
}

export function DemoTag() {
  return (
    <span className="inline-block rounded-sm border border-caution/40 bg-caution-bg px-1.5 py-px text-[10px] font-semibold tracking-wide text-caution">
      DEMO DATA
    </span>
  );
}

/** Price from a provider sandbox (e.g. Duffel test mode): never a real fare. */
export function TestTag() {
  return (
    <span className="inline-block rounded-sm border border-caution/40 bg-caution-bg px-1.5 py-px text-[10px] font-semibold tracking-wide text-caution">
      TEST FARE
    </span>
  );
}

/** Label for any non-live data origin. Renders nothing for live data. */
export function OriginTag({ origin }: { origin: string }) {
  if (origin === "demo") return <DemoTag />;
  if (origin === "test") return <TestTag />;
  return null;
}
