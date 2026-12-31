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
import type { EvaluationCase, EvaluationResult } from "@/lib/dealpilot/evaluations";
import { FlaskConical, Play } from "lucide-react";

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

interface TipPayload {
  name?: string;
  value?: number;
  color?: string;
  payload?: Record<string, string | number>;
}

function PercentTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TipPayload[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dp-chart-tooltip">
      <div className="dp-chart-tooltip-head">
        <strong>{label}</strong>
      </div>
      {payload.map((entry) => (
        <div className="dp-chart-tooltip-row" key={entry.name}>
          <span>
            <i style={{ background: entry.color }} />
            {entry.name}
          </span>
          <b>{typeof entry.value === "number" ? `${entry.value.toFixed(1)}%` : "—"}</b>
        </div>
      ))}
    </div>
  );
}

function MsTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: TipPayload[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="dp-chart-tooltip">
      <div className="dp-chart-tooltip-head">
        <strong>{label}</strong>
      </div>
      {payload.map((entry) => (
        <div className="dp-chart-tooltip-row" key={entry.name}>
          <span>
            <i style={{ background: entry.color }} />
            {entry.name}
          </span>
          <b>{typeof entry.value === "number" ? `${entry.value.toFixed(2)} ms` : "—"}</b>
        </div>
      ))}
    </div>
  );
}

export function EvaluationCharts({
  cases,
  results,
  baselineAccuracy,
  improvedAccuracy,
  baselinePassed,
  improvedPassed,
  baselineInvalid,
  improvedInvalid,
  totalCount,
  onRun,
  busy,
}: {
  cases: EvaluationCase[];
  results: EvaluationResult[];
  baselineAccuracy: number;
  improvedAccuracy: number;
  baselinePassed: number;
  improvedPassed: number;
  baselineInvalid: number;
  improvedInvalid: number;
  totalCount: number;
  onRun: () => void;
  busy: boolean;
}) {
  const reduced = useReducedMotion();

  if (!results.length) {
    return (
      <section className="chart-panel chart-empty" aria-label="Evaluation charts awaiting run">
        <div className="chart-empty-inner">
          <span className="assistant-icon">
            <FlaskConical size={22} />
          </span>
          <h3>Measured charts appear after running the suite</h3>
          <p>
            No placeholder or estimated numbers are plotted. Run all 14 cases to measure accuracy,
            category breakdowns, and execution latency.
          </p>
          <button className="primary-button" disabled={busy} onClick={onRun}>
            <Play size={15} />
            {busy ? "Running tests…" : "Run evaluation suite"}
          </button>
        </div>
      </section>
    );
  }

  // Group accuracy strictly from executed results.
  const groups = [...new Set(cases.map((c) => c.group))];
  const categoryData = groups
    .map((group) => {
      const ids = new Set(cases.filter((c) => c.group === group).map((c) => c.id));
      const bRows = results.filter((r) => r.strategy === "baseline" && ids.has(r.caseId));
      const iRows = results.filter((r) => r.strategy === "improved" && ids.has(r.caseId));
      if (!bRows.length && !iRows.length) return null;
      return {
        group,
        baseline: bRows.length
          ? Number(((100 * bRows.filter((r) => r.pass).length) / bRows.length).toFixed(1))
          : 0,
        improved: iRows.length
          ? Number(((100 * iRows.filter((r) => r.pass).length) / iRows.length).toFixed(1))
          : 0,
      };
    })
    .filter((x): x is { group: string; baseline: number; improved: number } => x !== null);

  const latencyData = cases
    .map((c) => {
      const b = results.find((r) => r.caseId === c.id && r.strategy === "baseline");
      const i = results.find((r) => r.caseId === c.id && r.strategy === "improved");
      if (!b && !i) return null;
      return {
        name: c.id,
        baseline: b ? Number(b.elapsed.toFixed(2)) : 0,
        improved: i ? Number(i.elapsed.toFixed(2)) : 0,
      };
    })
    .filter((x): x is { name: string; baseline: number; improved: number } => x !== null);

  const passPctBaseline = totalCount ? (baselinePassed / totalCount) * 100 : 0;
  const passPctImproved = totalCount ? (improvedPassed / totalCount) * 100 : 0;

  return (
    <div className="eval-charts-grid">
      <section className="chart-panel" aria-label="Overall strategy performance">
        <div className="chart-panel-head">
          <div>
            <span className="eyebrow">HEAD-TO-HEAD SUMMARY</span>
            <h3>Strategy accuracy</h3>
            <p>Measured pass rate on {totalCount} executed cases</p>
          </div>
          <span className="pass-badge">
            +{(improvedAccuracy - baselineAccuracy).toFixed(1)} pp lift
          </span>
        </div>
        <div className="chart-bars">
          <div className="chart-bar-item">
            <div className="chart-bar-meta">
              <span>Baseline (lowest listed)</span>
              <strong>
                {baselinePassed}/{totalCount} · {baselineAccuracy.toFixed(1)}%
              </strong>
            </div>
            <div className="bar-track">
              <div className="baseline-bar" style={{ width: `${passPctBaseline}%` }} />
            </div>
          </div>
          <div className="chart-bar-item">
            <div className="chart-bar-meta">
              <span>Improved (DealPilot rules)</span>
              <strong>
                {improvedPassed}/{totalCount} · {improvedAccuracy.toFixed(1)}%
              </strong>
            </div>
            <div className="bar-track">
              <div className="improved-bar" style={{ width: `${passPctImproved}%` }} />
            </div>
          </div>
        </div>
        <div className="eval-invalid-strip">
          <div>
            <small>Baseline invalid picks</small>
            <strong className={baselineInvalid > 0 ? "danger-text" : "success-text"}>
              {baselineInvalid}
            </strong>
          </div>
          <div>
            <small>Improved invalid picks</small>
            <strong className={improvedInvalid > 0 ? "danger-text" : "success-text"}>
              {improvedInvalid}
            </strong>
          </div>
          <div>
            <small>Accuracy delta</small>
            <strong className="success-text">
              {improvedAccuracy - baselineAccuracy >= 0 ? "+" : ""}
              {(improvedAccuracy - baselineAccuracy).toFixed(1)}%
            </strong>
          </div>
        </div>
      </section>

      <section className="chart-panel" aria-label="Accuracy by test category">
        <div className="chart-panel-head">
          <div>
            <span className="eyebrow">CATEGORY BREAKDOWN</span>
            <h3>Pass rate by evaluation group</h3>
            <p>Baseline vs improved accuracy across each test domain</p>
          </div>
        </div>
        <div className="chart-frame">
          <ResponsiveContainer width="100%" height={240}>
            <BarChart
              data={categoryData}
              margin={{ top: 10, right: 12, left: -10, bottom: 8 }}
              barGap={3}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="group"
                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                interval={0}
                angle={-22}
                textAnchor="end"
                height={48}
              />
              <YAxis
                domain={[0, 100]}
                tickFormatter={(v) => `${v}%`}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={<PercentTooltip />}
                cursor={{ fill: "var(--accent)", opacity: 0.45 }}
              />
              <Legend
                wrapperStyle={{ fontSize: "12px", width: "100%", left: 0, paddingTop: "6px" }}
                iconType="circle"
                iconSize={8}
              />
              <Bar
                dataKey="baseline"
                name="Baseline"
                fill="var(--primary)"
                radius={[4, 4, 0, 0]}
                isAnimationActive={!reduced}
              />
              <Bar
                dataKey="improved"
                name="Improved"
                fill="var(--success)"
                radius={[4, 4, 0, 0]}
                isAnimationActive={!reduced}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section
        className="chart-panel chart-span-2"
        aria-label="Measured execution latency per case"
      >
        <div className="chart-panel-head">
          <div>
            <span className="eyebrow">MEASURED LATENCY</span>
            <h3>Execution time per test case (ms)</h3>
            <p>
              Actual browser <code>performance.now()</code> measurements. Notice timeout tests
              reflect the bounded retry window.
            </p>
          </div>
        </div>
        <div className="chart-frame">
          <ResponsiveContainer width="100%" height={200}>
            <BarChart
              data={latencyData}
              margin={{ top: 8, right: 12, left: -8, bottom: 8 }}
              barGap={2}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="name"
                tick={{ fill: "var(--muted-foreground)", fontSize: 10 }}
                axisLine={{ stroke: "var(--border)" }}
                tickLine={false}
                interval={0}
                angle={-35}
                textAnchor="end"
                height={56}
              />
              <YAxis
                tickFormatter={(v) => `${v}`}
                tick={{ fill: "var(--muted-foreground)", fontSize: 11 }}
                axisLine={false}
                tickLine={false}
                width={42}
              />
              <Tooltip content={<MsTooltip />} cursor={{ fill: "var(--accent)", opacity: 0.45 }} />
              <Legend
                wrapperStyle={{ fontSize: "12px", width: "100%", left: 0, paddingTop: "6px" }}
                iconType="circle"
                iconSize={8}
              />
              <Bar
                dataKey="baseline"
                name="Baseline (ms)"
                fill="var(--primary)"
                radius={[3, 3, 0, 0]}
                isAnimationActive={!reduced}
              />
              <Bar
                dataKey="improved"
                name="Improved (ms)"
                fill="var(--cyan)"
                radius={[3, 3, 0, 0]}
                isAnimationActive={!reduced}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </div>
  );
}
