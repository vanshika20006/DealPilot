import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Offer, Price } from "@/lib/dealpilot/types";

export interface CompareChartRow {
  offer: Offer;
  price: Price;
  excluded: boolean;
  reasons: string[];
  winner: boolean;
}

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const inrCompact = (n: number) =>
  n >= 1000 ? `₹${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k` : `₹${n}`;

function useReducedMotion() {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);
  return reduced;
}

interface TooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
  payload?: {
    store: string;
    excluded: boolean;
    reasons: string[];
    winner: boolean;
  };
}

function PriceTooltip({ active, payload }: { active?: boolean; payload?: TooltipPayloadItem[] }) {
  if (!active || !payload?.length) return null;
  const meta = payload[0]?.payload;
  if (!meta) return null;
  return (
    <div className="dp-chart-tooltip">
      <div className="dp-chart-tooltip-head">
        <strong>{meta.store}</strong>
        {meta.winner && <span className="best-badge">Best offer</span>}
        {meta.excluded && <span className="fail-badge">Excluded</span>}
      </div>
      {payload.map((item) => (
        <div className="dp-chart-tooltip-row" key={item.name}>
          <span>
            <i style={{ background: item.color }} />
            {item.name}
          </span>
          <b>{typeof item.value === "number" ? inr(item.value) : "—"}</b>
        </div>
      ))}
      {meta.excluded && meta.reasons.length > 0 && (
        <p className="dp-chart-tooltip-note">Excluded: {meta.reasons.join(", ")}</p>
      )}
    </div>
  );
}

export function ComparePriceChart({ rows }: { rows: CompareChartRow[] }) {
  const reduced = useReducedMotion();
  const data = rows.map((r) => ({
    store: r.excluded ? `${r.offer.store}*` : r.offer.store,
    listed: r.offer.price ?? 0,
    payable: r.price.payable,
    effective: r.price.effective,
    excluded: r.excluded,
    reasons: r.reasons,
    winner: r.winner,
  }));

  const values = data.flatMap((d) => [d.listed, d.payable, d.effective]).filter((v) => v > 0);
  const minVal = values.length ? Math.min(...values) : 0;
  const maxVal = values.length ? Math.max(...values) : 1000;
  // Tight baseline zoom only when values are large and close, with safe lower padding, clearly labelled.
  const domainMin =
    minVal > 4000
      ? Math.max(0, Math.floor((minVal - (maxVal - minVal) * 0.6 - 500) / 500) * 500)
      : 0;

  return (
    <section className="chart-panel" aria-label="Store price comparison chart">
      <div className="chart-panel-head">
        <div>
          <span className="eyebrow">VISUAL PRICE DECOMPOSITION</span>
          <h2>Listed vs Payable vs Effective Cost</h2>
          <p>
            Whole INR values from simulated fixture v1.{" "}
            {domainMin > 0
              ? `Axis starts at ${inr(domainMin)} to highlight store differences.`
              : "Axis starts at ₹0."}
          </p>
        </div>
      </div>
      <div className="chart-frame">
        <ResponsiveContainer width="100%" height={270}>
          <BarChart data={data} margin={{ top: 14, right: 16, left: 4, bottom: 8 }} barGap={5}>
            <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
            <XAxis
              dataKey="store"
              tick={{ fill: "var(--muted-foreground)", fontSize: 12 }}
              axisLine={{ stroke: "var(--border)" }}
              tickLine={false}
            />
            <YAxis
              domain={[domainMin, "auto"]}
              tickFormatter={inrCompact}
              tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
              axisLine={false}
              tickLine={false}
              width={64}
            />
            <Tooltip content={<PriceTooltip />} cursor={{ fill: "var(--accent)", opacity: 0.45 }} />
            <Legend
              wrapperStyle={{ fontSize: "12px", width: "100%", left: 0, paddingTop: "8px" }}
              iconType="circle"
              iconSize={8}
            />
            <Bar
              dataKey="listed"
              name="Listed price"
              fill="var(--chart-listed)"
              radius={[5, 5, 0, 0]}
              isAnimationActive={!reduced}
              animationDuration={450}
            />
            <Bar
              dataKey="payable"
              name="Payable today"
              fill="var(--primary)"
              radius={[5, 5, 0, 0]}
              isAnimationActive={!reduced}
              animationDuration={550}
            />
            <Bar
              dataKey="effective"
              name="Effective cost"
              fill="var(--success)"
              radius={[5, 5, 0, 0]}
              isAnimationActive={!reduced}
              animationDuration={650}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
      {rows.some((r) => r.excluded) && (
        <p className="chart-footnote">
          * Marked store is excluded by validation (out of stock, budget, variant, or data rules)
          and shown for transparency only.
        </p>
      )}
    </section>
  );
}
