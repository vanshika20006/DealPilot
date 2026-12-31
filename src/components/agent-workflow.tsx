import { useEffect, useState, type CSSProperties } from "react";
import {
  BrainCircuit,
  Search,
  Store,
  ShieldCheck,
  Calculator,
  ListOrdered,
  Check,
  LoaderCircle,
  AlertCircle,
  ChevronDown,
  Pause,
  Play,
  Zap,
  Sparkles,
} from "lucide-react";
import type { ToolActivity } from "@/lib/dealpilot/types";

export const stages = [
  { tool: "parseQuery", label: "Understand request", short: "Understand", icon: BrainCircuit },
  { tool: "searchProducts", label: "Search products", short: "Search", icon: Search },
  { tool: "getStoreOffers", label: "Fetch offers", short: "Offers", icon: Store },
  { tool: "validateOffers", label: "Validate eligibility", short: "Validate", icon: ShieldCheck },
  { tool: "calculateEffectivePrice", label: "Calculate price", short: "Price", icon: Calculator },
  { tool: "rankProducts", label: "Rank & explain", short: "Rank", icon: ListOrdered },
];

export function stageState(tool: string, activity: ToolActivity[]) {
  const events = activity.filter((a) => a.tool === tool);
  const last = events.at(-1);
  const completed = events.filter((e) => e.status !== "running");
  return {
    status: last?.status ?? "pending",
    elapsed: completed.reduce((sum, e) => sum + e.elapsed, 0),
    calls: completed.length,
    results: completed,
  };
}

function formatDetail(tool: string, detail: string) {
  if (tool !== "parseQuery" || !detail.startsWith("{")) return detail;
  try {
    const obj = JSON.parse(detail) as Record<string, unknown>;
    const parts: string[] = [];
    if (obj["category"]) parts.push(`category: ${String(obj["category"])}`);
    if (typeof obj["budget"] === "number")
      parts.push(`max: ₹${obj["budget"].toLocaleString("en-IN")}`);
    if (obj["brand"]) parts.push(`brand: ${String(obj["brand"])}`);
    if (Array.isArray(obj["features"]) && obj["features"].length)
      parts.push(`features: ${obj["features"].join(", ")}`);
    if (obj["payment"]) parts.push(`payment: ${String(obj["payment"])}`);
    return parts.length ? parts.join(" · ") : detail;
  } catch {
    return detail;
  }
}

export function AgentOrb({ activity, busy }: { activity: ToolActivity[]; busy: boolean }) {
  const [paused, setPaused] = useState(false);
  const [scrollAngle, setScrollAngle] = useState(0);

  useEffect(() => {
    if (paused) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (mq.matches) return;
    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const p = Math.min(1, Math.max(0, window.scrollY / 650));
        setScrollAngle(p);
      });
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
    };
  }, [paused]);

  const current = activity.at(-1);
  const active = stages.find((s) => s.tool === current?.tool);
  const hasError = activity.some((a) => a.status === "error");
  const doneCount = stages.filter((s) => stageState(s.tool, activity).status === "success").length;
  const totalElapsed = activity
    .filter((a) => a.status !== "running")
    .reduce((sum, a) => sum + a.elapsed, 0);

  const orbState = busy
    ? "running"
    : hasError
      ? "error"
      : doneCount === stages.length
        ? "complete"
        : "idle";

  const statusText = busy
    ? `${active?.short ?? "Engine"} running…`
    : hasError
      ? "Needs your input"
      : doneCount === stages.length
        ? `Verified · ${totalElapsed.toFixed(1)} ms`
        : "Engine ready";

  return (
    <div
      className={`agent-visual state-${orbState} ${paused ? "motion-paused" : ""}`}
      data-state={orbState}
      style={{ "--orb-scroll": scrollAngle.toFixed(4) } as CSSProperties}
    >
      <div className="orb-scene" aria-hidden="true">
        <div className="orb-grid" />
        <div className="orb-halo" />
        <div className="orb-aurora" />
        <div className="orb-pulse" />
        <div className="orb-orbit orbit-one">
          <span />
        </div>
        <div className="orb-orbit orbit-two">
          <span />
        </div>
        <div className="orb-ring ring-one" />
        <div className="orb-ring ring-two" />
        <div className="orb-ring ring-three" />
        <div className={`agent-core ${busy ? "working" : ""} ${orbState}`}>
          <span className="core-sheen" />
          {hasError ? (
            <AlertCircle size={28} strokeWidth={1.8} />
          ) : orbState === "complete" ? (
            <Sparkles size={26} strokeWidth={1.7} />
          ) : (
            <Zap size={28} strokeWidth={1.7} />
          )}
        </div>
        {stages.map((stage, i) => {
          const state = stageState(stage.tool, activity);
          return (
            <span
              key={stage.tool}
              className={`orb-node orb-node-${i} ${state.status}`}
              title={`${stage.label}: ${state.status}`}
            >
              <stage.icon size={12} />
            </span>
          );
        })}
      </div>
      <div className="orb-caption" role="status" aria-live="polite">
        <span className={`orb-status-pill ${orbState}`}>
          <span className="status-dot" />
          {statusText}
        </span>
        <small>
          {doneCount}/{stages.length} tools · zero LLM calls
        </small>
      </div>
      <button
        type="button"
        className="motion-control"
        aria-pressed={paused}
        aria-label={paused ? "Resume visual animation" : "Pause visual animation"}
        title={paused ? "Resume animation" : "Pause animation"}
        onClick={() => setPaused(!paused)}
      >
        {paused ? <Play size={12} /> : <Pause size={12} />}
      </button>
    </div>
  );
}

export function AgentWorkflow({ activity, busy }: { activity: ToolActivity[]; busy: boolean }) {
  const [expanded, setExpanded] = useState<string | null>(null);
  const selected = stages.find((s) => s.tool === expanded);
  const state = expanded ? stageState(expanded, activity) : null;
  const completedStages = stages.filter(
    (s) => stageState(s.tool, activity).status === "success",
  ).length;
  const hasError = activity.some((a) => a.status === "error");

  return (
    <section className="agent-flow" aria-label="Shopping tool workflow">
      <div className="flow-heading">
        <div>
          <span className="eyebrow">OBSERVABLE TOOL PIPELINE</span>
          <h2>Every decision has a trail.</h2>
        </div>
        <div className="flow-heading-right">
          <span className="flow-progress-chip">
            {completedStages}/{stages.length} verified
          </span>
          <span className={`flow-status ${busy ? "is-busy" : hasError ? "is-error" : "is-ready"}`}>
            {busy ? (
              <>
                <LoaderCircle size={13} className="spin" />
                Tools executing
              </>
            ) : hasError ? (
              <>
                <AlertCircle size={13} />
                Halted for clarification
              </>
            ) : (
              <>
                <ShieldCheck size={13} />
                Actual timing · zero artificial delay
              </>
            )}
          </span>
        </div>
      </div>
      <div className="flow-nodes">
        {stages.map((stage, i) => {
          const s = stageState(stage.tool, activity);
          return (
            <div
              className={`flow-step ${s.status}`}
              key={stage.tool}
              style={{ "--step-index": i } as CSSProperties}
            >
              <button
                type="button"
                className="flow-node"
                aria-label={`${stage.label} tool results`}
                aria-expanded={expanded === stage.tool}
                aria-controls={expanded === stage.tool ? `tool-detail-${stage.tool}` : undefined}
                onClick={() => setExpanded(expanded === stage.tool ? null : stage.tool)}
              >
                <span className="flow-node-top">
                  <span className="flow-icon">
                    <stage.icon size={16} />
                  </span>
                  <span className="flow-meta-right">
                    {s.calls > 1 && <span className="flow-call-badge">{s.calls}×</span>}
                    <span className="flow-number">0{i + 1}</span>
                  </span>
                </span>
                <strong>{stage.label}</strong>
                <span className="flow-node-bottom">
                  <span className={`flow-state-label ${s.status}`}>
                    {s.status === "success" ? (
                      <Check size={11} />
                    ) : s.status === "error" ? (
                      <AlertCircle size={11} />
                    ) : s.status === "running" ? (
                      <LoaderCircle size={11} className="spin" />
                    ) : null}
                    {s.status === "success" ? "Done" : s.status}
                  </span>
                  <small>
                    {s.status === "pending"
                      ? "—"
                      : s.status === "running"
                        ? "Live"
                        : `${s.elapsed.toFixed(2)} ms`}
                  </small>
                </span>
                <ChevronDown className="flow-chevron" size={13} aria-hidden="true" />
              </button>
              {i < stages.length - 1 && <span className="flow-connector" aria-hidden="true" />}
            </div>
          );
        })}
      </div>
      {selected && state && (
        <div className="flow-detail" id={`tool-detail-${selected.tool}`} key={selected.tool}>
          <div className="flow-detail-head">
            <div>
              <h3>{selected.label} — execution log</h3>
              <p>
                {state.results.length
                  ? `${state.results.length} recorded ${state.results.length === 1 ? "invocation" : "invocations"} · ${state.elapsed.toFixed(2)} ms cumulative`
                  : "Waiting for execution"}
              </p>
            </div>
            <code>{selected.tool}()</code>
          </div>
          {state.results.length ? (
            <div className="flow-detail-list">
              {state.results.map((r, i) => (
                <div className="flow-detail-row" key={i}>
                  <span className={`activity-label ${r.status}`}>{r.status}</span>
                  <span className="flow-detail-text">{formatDetail(selected.tool, r.detail)}</span>
                  <small>{r.elapsed.toFixed(2)} ms</small>
                </div>
              ))}
            </div>
          ) : (
            <p className="flow-detail-empty">
              {state.status === "running"
                ? "Executing — result not yet available."
                : "This tool did not execute for the current request."}
            </p>
          )}
        </div>
      )}
    </section>
  );
}
