import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { EvaluationResult } from "./evaluations";
import type { Run } from "./types";

export const tables = [
  "products",
  "stores",
  "offers",
  "evaluation_cases",
  "agent_runs",
  "tool_execution_logs",
  "evaluation_results",
] as const;
export interface TableStatus {
  table: (typeof tables)[number];
  status: "ready" | "missing" | "protected" | "error";
  message: string;
}
export interface DatabaseStatus {
  connected: boolean;
  ready: boolean;
  tables: TableStatus[];
}

const errorCode = (e: unknown) =>
  typeof e === "object" && e !== null && "code" in e ? String(e.code) : "";
/** PGRST205 / 42P01: the table does not exist, so the reviewed schema has not been applied. */
export const isSetupMissing = (e: unknown) => ["PGRST205", "42P01"].includes(errorCode(e));
export function describeError(e: unknown): string {
  if (isSetupMissing(e)) return "The DealPilot tables have not been created in Supabase yet.";
  if (typeof e === "object" && e !== null && "message" in e && e.message) return String(e.message);
  return "Supabase could not be reached.";
}

export async function checkDatabase(client: SupabaseClient): Promise<DatabaseStatus> {
  const result = await Promise.all(
    tables.map(async (table): Promise<TableStatus> => {
      const { error } = await client.from(table).select("*").limit(1);
      if (!error) return { table, status: "ready", message: "Reachable" };
      if (isSetupMissing(error)) return { table, status: "missing", message: "Not created" };
      // 42501: the table exists and refuses signed-out visitors, as intended.
      if (error.code === "42501")
        return { table, status: "protected", message: "Exists, sign-in required" };
      return { table, status: "error", message: error.message };
    }),
  );
  return {
    connected: result.some((t) => t.status !== "error"),
    ready: result.every((t) => t.status === "ready" || t.status === "protected"),
    tables: result,
  };
}

export async function saveRun(client: SupabaseClient, query: string, run: Run): Promise<string> {
  const { data, error } = await client
    .from("agent_runs")
    .insert({
      query,
      constraints: run.constraints,
      results: run.results,
      rejected: run.rejected,
      clarification: run.clarification,
      elapsed_ms: run.elapsed,
    })
    .select("id")
    .single();
  if (error) throw error;
  const { id } = z.object({ id: z.string() }).parse(data);
  const logs = await client.from("tool_execution_logs").insert(
    run.trace.map((t, step) => ({
      run_id: id,
      step,
      tool: t.tool,
      detail: t.detail,
      elapsed_ms: t.elapsed,
    })),
  );
  if (logs.error) {
    // Never leave a run that looks complete but has lost its evidence.
    await client.from("agent_runs").delete().eq("id", id);
    throw logs.error;
  }
  return id;
}

const savedRun = z.object({
  id: z.string(),
  query: z.string(),
  label: z.string().nullable(),
  clarification: z.string().nullable(),
  elapsed_ms: z.number().nullable(),
  created_at: z.string(),
  constraints: z.object({ payment: z.string() }),
  results: z.array(
    z.object({
      product: z.object({ name: z.string() }),
      offer: z.object({ store: z.string() }),
      price: z.object({ payable: z.number(), effective: z.number() }),
    }),
  ),
  tool_execution_logs: z.array(
    z.object({ step: z.number(), tool: z.string(), detail: z.string(), elapsed_ms: z.number() }),
  ),
});
export type SavedRun = z.infer<typeof savedRun>;

export async function listRuns(client: SupabaseClient): Promise<SavedRun[]> {
  const { data, error } = await client
    .from("agent_runs")
    .select(
      "id,query,label,clarification,elapsed_ms,created_at,constraints,results,tool_execution_logs(step,tool,detail,elapsed_ms)",
    )
    .order("created_at", { ascending: false })
    .order("step", { referencedTable: "tool_execution_logs" })
    .limit(30);
  if (error) throw error;
  return z.array(savedRun).parse(data);
}

// Row-level security hides other people's rows, so "nothing changed" has to be reported as a failure.
const requireChange = (rows: unknown[] | null) => {
  if (!rows?.length) throw new Error("That saved item no longer exists.");
};
export async function renameRun(client: SupabaseClient, id: string, label: string) {
  const { data, error } = await client
    .from("agent_runs")
    .update({ label: label.trim() || null })
    .eq("id", id)
    .select("id");
  if (error) throw error;
  requireChange(data);
}
export async function deleteRun(client: SupabaseClient, id: string) {
  const { data, error } = await client.from("agent_runs").delete().eq("id", id).select("id");
  if (error) throw error;
  requireChange(data);
}

export async function saveEvaluations(
  client: SupabaseClient,
  results: EvaluationResult[],
): Promise<string> {
  const suite_id = crypto.randomUUID();
  const { error } = await client.from("evaluation_results").insert(
    results.map((r) => ({
      suite_id,
      case_id: r.caseId,
      strategy: r.strategy,
      actual_output: r.actual,
      expected_output: r.expected,
      passed: r.pass,
      elapsed_ms: r.elapsed,
      tool_calls: r.toolCalls,
      invalid_count: r.invalidCount,
      trace: r.trace,
    })),
  );
  if (error) throw error;
  return suite_id;
}

const evaluationRow = z.object({
  suite_id: z.string(),
  created_at: z.string(),
  case_id: z.string(),
  strategy: z.enum(["baseline", "improved"]),
  actual_output: z.string(),
  expected_output: z.string(),
  passed: z.boolean(),
  elapsed_ms: z.number(),
  tool_calls: z.number(),
  invalid_count: z.number(),
  trace: z.array(z.object({ tool: z.string(), detail: z.string(), elapsed: z.number() })),
});
export interface SavedSuite {
  id: string;
  createdAt: string;
  results: EvaluationResult[];
}
export async function listSuites(client: SupabaseClient, limit = 560): Promise<SavedSuite[]> {
  const { data, error } = await client
    .from("evaluation_results")
    .select(
      "suite_id,created_at,case_id,strategy,actual_output,expected_output,passed,elapsed_ms,tool_calls,invalid_count,trace",
    )
    .order("created_at", { ascending: false })
    .order("suite_id")
    .limit(limit);
  if (error) throw error;
  const suites = new Map<string, SavedSuite>();
  for (const r of z.array(evaluationRow).parse(data)) {
    const suite = suites.get(r.suite_id) ?? {
      id: r.suite_id,
      createdAt: r.created_at,
      results: [],
    };
    suite.results.push({
      caseId: r.case_id,
      strategy: r.strategy,
      actual: r.actual_output,
      expected: r.expected_output,
      pass: r.passed,
      elapsed: r.elapsed_ms,
      toolCalls: r.tool_calls,
      invalidCount: r.invalid_count,
      trace: r.trace,
    });
    suites.set(r.suite_id, suite);
  }
  const list = [...suites.values()];
  // The oldest suite may be cut off by the limit, which would make its accuracy wrong.
  return data.length === limit && list.length > 1 ? list.slice(0, -1) : list;
}
export async function deleteSuite(client: SupabaseClient, id: string) {
  const { data, error } = await client
    .from("evaluation_results")
    .delete()
    .eq("suite_id", id)
    .select("id");
  if (error) throw error;
  requireChange(data);
}
