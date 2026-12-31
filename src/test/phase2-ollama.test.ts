import { describe, expect, it } from "vitest";
import { OllamaProvider, validateLoopbackUrl } from "@/lib/dealpilot/ollama.server";
import { stripThinkingBlocks } from "@/lib/dealpilot/schemas";
import { agentToolSchemas } from "@/lib/dealpilot/agent";

describe("Ollama loopback URL security", () => {
  it("allows http loopback hosts only", () => {
    expect(validateLoopbackUrl("http://127.0.0.1:11434").origin).toBe("http://127.0.0.1:11434");
    expect(validateLoopbackUrl("http://localhost:11434").origin).toBe("http://localhost:11434");
    expect(validateLoopbackUrl("http://[::1]:11434").origin).toBe("http://[::1]:11434");
  });

  it("blocks external hosts, 0.0.0.0, https, credentials, and query strings", () => {
    expect(() => validateLoopbackUrl("http://example.com:11434")).toThrow(/non-loopback/i);
    expect(() => validateLoopbackUrl("http://0.0.0.0:11434")).toThrow(/non-loopback/i);
    expect(() => validateLoopbackUrl("http://169.254.169.254/latest")).toThrow(/non-loopback/i);
    expect(() => validateLoopbackUrl("https://127.0.0.1:11434")).toThrow(/http:\/\//i);
    expect(() => validateLoopbackUrl("http://user:pass@127.0.0.1:11434")).toThrow(/credentials/i);
    expect(() => validateLoopbackUrl("http://127.0.0.1:11434?x=1")).toThrow(/query/i);
  });

  it("rejects invalid model identifiers", () => {
    expect(() => new OllamaProvider({ model: "qwen3:4b; rm -rf /" })).toThrow(/invalid/i);
  });
});

describe("OllamaProvider healthCheck and /api/chat", () => {
  it("reports connected when target model is installed", async () => {
    const provider = new OllamaProvider({
      model: "qwen3:4b",
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            models: [
              {
                name: "qwen3:4b",
                size: 2_500_000_000,
                details: { parameter_size: "4.0B" },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        ),
    });
    const health = await provider.healthCheck();
    expect(health).toMatchObject({
      connected: true,
      status: "connected",
      modelAvailable: true,
      configuredModel: "qwen3:4b",
    });
  });

  it("reports model_missing when Ollama runs without qwen3:4b", async () => {
    const provider = new OllamaProvider({
      model: "qwen3:4b",
      fetchImpl: async () =>
        new Response(JSON.stringify({ models: [{ name: "llama3.2:1b" }] }), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
    });
    const health = await provider.healthCheck();
    expect(health.connected).toBe(true);
    expect(health.status).toBe("model_missing");
    expect(health.modelAvailable).toBe(false);
    expect(health.message).toContain("ollama pull qwen3:4b");
  });

  it("reports disconnected cleanly when loopback refuses connection", async () => {
    const provider = new OllamaProvider({
      fetchImpl: async () => {
        throw new Error("ECONNREFUSED");
      },
    });
    const health = await provider.healthCheck();
    expect(health.connected).toBe(false);
    expect(health.status).toBe("disconnected");
  });

  it("sends think:false, stream:false, num_ctx:4096 and parses tool_calls", async () => {
    let sentBody: Record<string, unknown> | undefined;
    const provider = new OllamaProvider({
      model: "qwen3:4b",
      fetchImpl: async (_url, init) => {
        sentBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
        return new Response(
          JSON.stringify({
            model: "qwen3:4b",
            message: {
              role: "assistant",
              content: "<think>private reasoning should be stripped</think>Checking catalog.",
              tool_calls: [
                {
                  function: {
                    name: "searchProducts",
                    arguments: { query: "phone under 35000", category: "phone" },
                  },
                },
              ],
            },
            done: true,
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    const response = await provider.complete(
      [{ role: "user", content: "Find a phone under 35000" }],
      agentToolSchemas,
    );

    expect(sentBody?.["think"]).toBe(false);
    expect(sentBody?.["stream"]).toBe(false);
    expect((sentBody?.["options"] as Record<string, unknown>)?.["num_ctx"]).toBe(4096);
    expect(response.status).toBe("ok");
    expect(response.message).toBe("Checking catalog.");
    expect(response.toolCalls).toHaveLength(1);
    expect(response.toolCalls[0]).toMatchObject({
      name: "searchProducts",
      arguments: { query: "phone under 35000", category: "phone" },
    });
  });

  it("rejects malformed JSON from /api/chat", async () => {
    const provider = new OllamaProvider({
      fetchImpl: async () => new Response("not-json", { status: 200 }),
    });
    await expect(provider.complete([], agentToolSchemas)).rejects.toThrow(/malformed JSON/i);
  });

  it("strips closed, unclosed, and stray-closing </think> blocks", () => {
    expect(stripThinkingBlocks("<think>secret</think>Visible answer.")).toBe("Visible answer.");
    expect(stripThinkingBlocks("Intro <think>dangling secret")).toBe("Intro");
    expect(stripThinkingBlocks("Leaked reasoning text </think>\n\nGrounded summary.")).toBe(
      "Grounded summary.",
    );
  });
});
