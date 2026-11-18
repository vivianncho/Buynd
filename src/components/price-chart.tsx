"use client";

import { useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

type Point = { t: number; p: number };
const RANGES = { "1W": 7, "1M": 30, "3M": 90, ALL: Infinity } as const;
type Range = keyof typeof RANGES;

const usd = (cents: number) =>
  (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: cents % 100 ? 2 : 0 });
const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric" });

/**
 * Plots stored observations only. Points are joined by straight segments;
 * a gap longer than 3× the typical interval is drawn as a break, because no
 * observation exists there.
 */
export function PriceChart({ points, lowMinor }: { points: Point[]; lowMinor?: number }) {
  const [range, setRange] = useState<Range>("1M");
  const data = useMemo(() => {
    const latest = points.at(-1)?.t ?? 0;
    const inRange = points.filter((p) => latest - p.t <= RANGES[range] * 86_400_000);
    const gaps = inRange.slice(1).map((p, i) => p.t - inRange[i].t).sort((a, b) => a - b);
    const typical = gaps[Math.floor(gaps.length / 2)] ?? 0;
    const out: { t: number; p: number | null }[] = [];
    inRange.forEach((p, i) => {
      if (i > 0 && typical && p.t - inRange[i - 1].t > typical * 3) out.push({ t: (p.t + inRange[i - 1].t) / 2, p: null });
      out.push(p);
    });
    return out;
  }, [points, range]);

  const prices = data.map((d) => d.p).filter((p): p is number => p !== null);
  const min = Math.min(...prices);
  const max = Math.max(...prices);
  // Pad the domain so small moves are not exaggerated: at least ±10% of the midpoint.
  const mid = (min + max) / 2;
  const half = Math.max((max - min) / 2 * 1.2, mid * 0.1);
  const domain = [Math.max(0, Math.floor((mid - half) / 100) * 100), Math.ceil((mid + half) / 100) * 100];

  return (
    <div>
      <div role="group" aria-label="Chart range" className="mb-3 flex gap-1">
        {(Object.keys(RANGES) as Range[]).map((r) => (
          <button
            key={r}
            type="button"
            onClick={() => setRange(r)}
            aria-pressed={range === r}
            className={`h-8 rounded px-3 text-sm ${range === r ? "bg-ink text-white" : "text-ink-muted hover:bg-line/60"}`}
          >
            {r}
          </button>
        ))}
      </div>
      {prices.length < 2 ? (
        <p className="py-16 text-center text-sm text-ink-muted">
          {prices.length === 1 ? "One observation in this range. The chart appears after the next check." : "No observations in this range."}
        </p>
      ) : (
        <div className="h-64 w-full" aria-label={`Price history, ${range}. From ${usd(prices[0])} to ${usd(prices.at(-1)!)}; low ${usd(min)}, high ${usd(max)}.`} role="img">
          <ResponsiveContainer>
            <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
              <CartesianGrid stroke="#e4e3df" vertical={false} />
              <XAxis dataKey="t" type="number" scale="time" domain={["dataMin", "dataMax"]} tickFormatter={day} tick={{ fontSize: 12, fill: "#6f6e69" }} tickLine={false} axisLine={{ stroke: "#cfcdc7" }} minTickGap={40} />
              <YAxis domain={domain} tickFormatter={(v) => usd(v)} tick={{ fontSize: 12, fill: "#6f6e69" }} tickLine={false} axisLine={false} width={64} />
              {lowMinor ? <ReferenceLine y={lowMinor} stroke="#1d6b43" strokeDasharray="3 3" label={{ value: "Tracked low", position: "insideBottomRight", fontSize: 11, fill: "#1d6b43" }} /> : null}
              <Tooltip
                formatter={(v) => [usd(Number(v)), "Observed price"]}
                labelFormatter={(t) => new Date(Number(t)).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                contentStyle={{ borderRadius: 6, borderColor: "#cfcdc7", fontSize: 13 }}
              />
              <Line type="linear" dataKey="p" stroke="#191918" strokeWidth={1.75} dot={false} activeDot={{ r: 4 }} connectNulls={false} isAnimationActive={false} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
      <p className="mt-2 text-xs text-ink-faint">Each point is a stored price check. Breaks mean no check succeeded in that period.</p>
    </div>
  );
}
