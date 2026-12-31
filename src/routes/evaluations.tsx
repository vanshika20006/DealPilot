import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import {
  Download,
  FlaskConical,
  Play,
  RotateCcw,
  Check,
  X,
  ChevronDown,
  Activity,
} from "lucide-react";
import { SaveStatus } from "@/components/save-status";
import { useSave } from "@/hooks/use-supabase";
import { saveEvaluations } from "@/lib/dealpilot/persistence";
import { getSupabase } from "@/lib/supabase";
import { AnimatedNumber } from "@/components/animated-number";
import { EvaluationCharts } from "@/components/evaluation-charts";
import { Shell, PageTitle } from "@/components/dealpilot";
import {
  evaluationCases,
  runEvaluations,
  metrics,
  type EvaluationResult,
} from "@/lib/dealpilot/evaluations";
import { exportResults } from "@/lib/dealpilot/export";
import { pageHead } from "@/lib/dealpilot/meta";

export const Route = createFileRoute("/evaluations")({
  head: () =>
    pageHead(
      "Evaluation Lab",
      "Measure baseline and improved shopping strategies on reproducible test cases.",
    ),
  component: Evaluations,
});

function Evaluations() {
  const [results, setResults] = useState<EvaluationResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [traceId, setTraceId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const { state: saveState, save } = useSave();
  const baseline = metrics(results, "baseline");
  const improved = metrics(results, "improved");

  const execute = async (id?: string) => {
    setBusy(true);
    setError("");
    try {
      const fresh = await runEvaluations(
        id ? evaluationCases.filter((c) => c.id === id) : evaluationCases,
      );
      setResults((prev) => (id ? [...prev.filter((r) => r.caseId !== id), ...fresh] : fresh));
      void save(() => saveEvaluations(getSupabase(), fresh));
    } catch {
      setError("The suite could not finish. Please rerun.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Shell>
      <PageTitle
        eyebrow="LESS GUESSWORK. MORE GROUND TRUTH."
        title="Don't trust the agent. Test it."
        description="Two strategies. One dataset. Reproducible evidence for every recommendation."
        action={
          <button
            type="button"
            className="primary-button"
            disabled={busy}
            onClick={() => {
              void execute();
            }}
          >
            <Play size={15} />
            {busy ? "Running tests…" : "Run evaluation suite"}
          </button>
        }
      />
      <div className="lab-banner">
        <span className="assistant-icon">
          <FlaskConical size={22} />
        </span>
        <div>
          <h3>A small lab for better shopping decisions.</h3>
          <p>
            Baseline selects the lowest listed price. Improved validates offers, checks constraints,
            and ranks effective cost.
          </p>
        </div>
        <span className="neutral-badge">14 REPRODUCIBLE CASES</span>
      </div>
      <SaveStatus state={saveState} />
      <div className="metric-grid">
        {[
          {
            label: "Improved accuracy",
            number: results.length ? improved.accuracy : null,
            decimals: 1,
            suffix: "%",
            note: results.length
              ? `${improved.passed} / ${improved.count} cases passed`
              : "Run the suite to measure",
            icon: Check,
            tone: results.length ? "is-success" : "",
          },
          {
            label: "Baseline accuracy",
            number: results.length ? baseline.accuracy : null,
            decimals: 1,
            suffix: "%",
            note: results.length
              ? `${baseline.passed} / ${baseline.count} cases passed`
              : "Lowest listed price strategy",
            icon: Activity,
            tone: "",
          },
          {
            label: "Invalid recommendations",
            number: results.length ? improved.invalid : null,
            decimals: 0,
            suffix: "",
            note: results.length ? `Baseline: ${baseline.invalid} invalid` : "Improved strategy",
            icon: FlaskConical,
            tone: results.length && improved.invalid === 0 ? "is-success" : "",
          },
          {
            label: "Total execution time",
            number: results.length ? improved.elapsed + baseline.elapsed : null,
            decimals: 1,
            suffix: " ms",
            note: results.length
              ? `${improved.calls + baseline.calls} observed tool calls`
              : "Measured, never estimated",
            icon: RotateCcw,
            tone: "",
          },
        ].map((m) => (
          <div className={`metric-card ${m.tone}`} key={m.label}>
            <div>
              {m.label}
              <m.icon size={16} />
            </div>
            <AnimatedNumber value={m.number} decimals={m.decimals} suffix={m.suffix} />
            <small>{m.note}</small>
          </div>
        ))}
      </div>

      <EvaluationCharts
        cases={evaluationCases}
        results={results}
        baselineAccuracy={baseline.accuracy}
        improvedAccuracy={improved.accuracy}
        baselinePassed={baseline.passed}
        improvedPassed={improved.passed}
        baselineInvalid={baseline.invalid}
        improvedInvalid={improved.invalid}
        totalCount={improved.count}
        onRun={() => {
          void execute();
        }}
        busy={busy}
      />

      {error && (
        <div className="notice" role="alert">
          {error}
        </div>
      )}
      <section className="table-panel">
        <div className="panel-title">
          <div>
            <h2>
              Test cases <span className="nav-count">14</span>
            </h2>
            <p>Actual outputs compared to explicit, fixed expectations.</p>
          </div>
          <div className="export-actions">
            <button
              type="button"
              className="secondary-button"
              disabled={!results.length || busy}
              onClick={() => exportResults(results, "json")}
            >
              <Download size={14} />
              JSON
            </button>
            <button
              type="button"
              className="secondary-button"
              disabled={!results.length || busy}
              onClick={() => exportResults(results, "csv")}
            >
              <Download size={14} />
              CSV
            </button>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Test case</th>
                <th>Expected output</th>
                <th>Baseline</th>
                <th>Improved</th>
                <th>Elapsed / calls</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {evaluationCases.map((c, i) => {
                const b = results.find((r) => r.caseId === c.id && r.strategy === "baseline");
                const r = results.find((r) => r.caseId === c.id && r.strategy === "improved");
                return (
                  <tr key={c.id} className={traceId === c.id ? "selected-row" : ""}>
                    <td>
                      <div className="case-name">
                        <span className="case-num">{String(i + 1).padStart(2, "0")}</span>
                        <div>
                          <strong>{c.name}</strong>
                          <small>{c.group}</small>
                        </div>
                      </div>
                    </td>
                    <td>
                      <code className="code-pill">{c.expected}</code>
                    </td>
                    <td>
                      {b ? (
                        <button
                          type="button"
                          aria-label={`Inspect ${c.name} baseline ${b.pass ? "pass" : "failure"}`}
                          onClick={() => setTraceId(c.id)}
                          className={b.pass ? "pass-badge" : "fail-badge"}
                        >
                          {b.pass ? <Check size={12} /> : <X size={12} />}{" "}
                          {b.pass ? "Pass" : "Fail"}
                        </button>
                      ) : (
                        <span className="small-text">Not run</span>
                      )}
                    </td>
                    <td>
                      {r ? (
                        <button
                          type="button"
                          aria-label={`Inspect ${c.name} improved ${r.pass ? "pass" : "failure"}`}
                          onClick={() => setTraceId(c.id)}
                          className={r.pass ? "pass-badge" : "fail-badge"}
                        >
                          {r.pass ? <Check size={12} /> : <X size={12} />}{" "}
                          {r.pass ? "Pass" : "Fail"}
                        </button>
                      ) : (
                        <span className="small-text">Not run</span>
                      )}
                    </td>
                    <td className="mono-num">
                      {r ? `${r.elapsed.toFixed(2)} ms / ${r.toolCalls}` : "—"}
                    </td>
                    <td>
                      <div className="case-actions">
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`Rerun ${c.name}`}
                          disabled={busy}
                          onClick={() => {
                            void execute(c.id);
                          }}
                        >
                          <Play size={14} />
                        </button>
                        <button
                          type="button"
                          className="text-button"
                          disabled={!r}
                          onClick={() => setTraceId(traceId === c.id ? null : c.id)}
                        >
                          Trace
                          <ChevronDown size={12} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {traceId && (
        <section className="trace-panel">
          <div className="trace-panel-head">
            <div>
              <h3>{evaluationCases.find((c) => c.id === traceId)?.name} — execution traces</h3>
              <p>Expected vs actual results from the selected test. No inferred outputs.</p>
            </div>
            <button type="button" className="secondary-button" onClick={() => setTraceId(null)}>
              Close trace
            </button>
          </div>
          {results
            .filter((r) => r.caseId === traceId)
            .map((r) => (
              <div className="evaluation-trace" key={r.strategy}>
                <h4>
                  <span>
                    {r.strategy}: expected <code>{r.expected}</code> / actual{" "}
                    <code>{r.actual}</code>
                  </span>
                  <span className={r.pass ? "pass-badge" : "fail-badge"}>
                    {r.pass ? "PASS" : "FAIL"}
                  </span>
                </h4>
                {r.trace.map((t, i) => (
                  <p key={i}>
                    <code>{t.tool}</code> {t.detail} <small>({t.elapsed.toFixed(2)} ms)</small>
                  </p>
                ))}
              </div>
            ))}
        </section>
      )}
      <div className="lab-bottom">
        <span>
          <Check size={14} />
          Only measured results are reported
        </span>
        <span>Cost: Not applicable — no LLM connected</span>
      </div>
    </Shell>
  );
}
