import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import { catalogProvider, fetchCatalog, fixtureCatalog } from "@/lib/dealpilot/catalog";
import { defaultConstraints, runAgent } from "@/lib/dealpilot/engine";
import { checkDatabase, deleteRun, describeError, saveRun } from "@/lib/dealpilot/persistence";

type Reply = { status: number; body: unknown };
function fakeClient(reply: (method: string, table: string) => Reply) {
  const calls: string[] = [];
  const client = createClient("https://example.test", "key", {
    auth: { persistSession: false },
    global: {
      fetch: async (input, init) => {
        const table = new URL(String(input)).pathname.split("/").at(-1) ?? "";
        const method = init?.method ?? "GET";
        calls.push(`${method} ${table}`);
        const r = reply(method, table);
        return new Response(JSON.stringify(r.body), {
          status: r.status,
          headers: { "content-type": "application/json" },
        });
      },
    },
  });
  return { client, calls };
}
const missing = { status: 404, body: { code: "PGRST205", message: "Could not find the table" } };

describe("Supabase persistence", () => {
  it("reports missing tables as connected but not ready", async () => {
    const status = await checkDatabase(fakeClient(() => missing).client);
    expect(status).toMatchObject({ connected: true, ready: false });
    expect(status.tables.every((t) => t.status === "missing")).toBe(true);
  });
  it("never keeps a saved run whose tool activity failed to save", async () => {
    const run = await runAgent("Phone under 35000", defaultConstraints);
    const { client, calls } = fakeClient((method, table) =>
      table === "tool_execution_logs"
        ? { status: 500, body: { code: "XX000", message: "log failure" } }
        : { status: method === "POST" ? 201 : 200, body: { id: "run-1" } },
    );
    await expect(saveRun(client, "q", run)).rejects.toMatchObject({ message: "log failure" });
    expect(calls).toEqual(["POST agent_runs", "POST tool_execution_logs", "DELETE agent_runs"]);
  });
  it("does not report success when a delete changed nothing", async () => {
    const { client } = fakeClient(() => ({ status: 200, body: [] }));
    await expect(deleteRun(client, "someone-elses")).rejects.toThrow("no longer exists");
  });
  it("refuses a missing or empty catalogue so the page can use the fixtures", async () => {
    const error = await fetchCatalog(fakeClient(() => missing).client).catch((e: unknown) => e);
    expect(describeError(error)).toContain("have not been created");
    await expect(
      fetchCatalog(fakeClient(() => ({ status: 200, body: [] })).client),
    ).rejects.toThrow("empty");
  });
  it("gives the same recommendations through the catalogue provider", async () => {
    const q = "Find a phone under ₹35,000 with a good camera and battery";
    const direct = await runAgent(q);
    const viaCatalog = await runAgent(
      q,
      undefined,
      catalogProvider(async () => fixtureCatalog),
    );
    expect(viaCatalog.results).toEqual(direct.results);
  });
});
