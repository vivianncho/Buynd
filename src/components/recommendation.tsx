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
