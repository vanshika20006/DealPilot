import type { EvaluationResult } from "./evaluations";
export function exportResults(results: EvaluationResult[], format: "json" | "csv") {
  const content =
    format === "json"
      ? JSON.stringify(
          {
            mode: "Rule-based demo — no LLM connected",
            cost: "Not applicable — no LLM connected",
            results,
          },
          null,
          2,
        )
      : [
          "caseId,strategy,expected,actual,pass,elapsedMs,toolCalls,invalidCount",
          ...results.map((r) =>
            [
              r.caseId,
              r.strategy,
              r.expected,
              r.actual,
              r.pass,
              r.elapsed,
              r.toolCalls,
              r.invalidCount,
            ]
              .map((v) => `"${String(v).replaceAll('"', '""')}"`)
              .join(","),
          ),
        ].join("\n");
  const blob = new Blob([content], {
    type: format === "json" ? "application/json" : "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `dealpilot-evaluations.${format}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
