import { describe, expect, it } from "vitest";
import { OllamaProvider } from "@/lib/dealpilot/ollama.server";
import { runLiveShoppingAgent, verifyLiveNumbers } from "@/lib/dealpilot/live-agent";
import { normalizeSerpApiShoppingResults } from "@/lib/dealpilot/live-provider.server";
import type { LLMProvider, LiveListing, ModelResponse } from "@/lib/dealpilot/types";

function scriptedLlm(replies: ModelResponse[]): LLMProvider {
  let i = 0;
  return {
    async complete() {
      return replies[i++] ?? { status: "ok", message: "", toolCalls: [] };
    },
  };
}

describe("Phase 3 Ollama warm-up and /api/ps state", () => {
  it("reports loadedInVram true when /api/ps includes qwen3:4b", async () => {
    const provider = new OllamaProvider({
      model: "qwen3:4b",
      fetchImpl: async (url) => {
        if (String(url).endsWith("/api/ps")) {
          return new Response(
            JSON.stringify({
              models: [
                {
                  name: "qwen3:4b",
                  size_vram: 3_175_004_241,
                  context_length: 4096,
                  expires_at: "2026-12-31T12:00:00Z",
                },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({ models: [{ name: "qwen3:4b", size: 2_500_000_000 }] }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });
    const health = await provider.healthCheck();
    expect(health.connected).toBe(true);
    expect(health.loadedInVram).toBe(true);
    expect(health.vramBytes).toBe(3_175_004_241);
    expect(health.contextLength).toBe(4096);
    expect(health.message).toMatch(/warm/i);
  });

  it("single-flight warmUp shares one concurrent /api/generate request", async () => {
    let generateCalls = 0;
    let psCount = 0;
    const provider = new OllamaProvider({
      baseUrl: "http://127.0.0.1:11499",
      model: "qwen3:4b",
      fetchImpl: async (url) => {
        if (String(url).endsWith("/api/ps")) {
          psCount++;
          return new Response(
            JSON.stringify({
              models: psCount >= 2 ? [{ name: "qwen3:4b", size_vram: 3_175_004_241 }] : [],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        generateCalls++;
        await new Promise((r) => setTimeout(r, 25));
        return new Response(JSON.stringify({ done: true }), { status: 200 });
      },
    });

    const [a, b] = await Promise.all([provider.warmUp(), provider.warmUp()]);
    expect(generateCalls).toBe(1);
    expect(a.ok).toBe(true);
    expect(b.ok).toBe(true);
    expect(a.loadedInVram).toBe(true);
  });
});

describe("Phase 3 Live Shopping Agent & anomaly guards", () => {
  const sampleListing: LiveListing = {
    id: "live-1",
    title: "Samsung Galaxy A55 5G (8GB/128GB)",
    merchant: "Croma",
    sourceUrl: "https://www.croma.com/a55",
    fetchedAt: "2026-12-31T06:00:00Z",
    variant: "8 GB / 128 GB",
    price: 30999,
    currency: "INR",
    inStock: null,
    shipping: 0,
    shippingText: "Free delivery",
    coupon: null,
    couponTerms: null,
    thumbnail: null,
    provider: "serpapi-google-shopping-in",
    verificationStatus: "unverified_live",
    notes: ["Real-time stock is unknown from shopping search snippets."],
  };

  it("caps live API calls at 1 per request and blocks unknown tools", async () => {
    let liveCalls = 0;
    const llm = scriptedLlm([
      {
        status: "ok",
        message: "",
        toolCalls: [
          { id: "bad", name: "buyNow", arguments: {} },
          { id: "l1", name: "searchLiveShoppingIndia", arguments: { query: "Samsung A55 India" } },
          { id: "l2", name: "searchLiveShoppingIndia", arguments: { query: "duplicate query" } },
        ],
      },
      {
        status: "ok",
        message: "Found unverified snippet from Croma at ₹30,999 (stock unknown).",
        toolCalls: [],
      },
    ]);

    const res = await runLiveShoppingAgent("Find Samsung A55", {
      llm,
      modelName: "qwen3:4b",
      searchLive: async () => {
        liveCalls++;
        return {
          listings: [sampleListing],
          fetchedAt: sampleListing.fetchedAt,
          error: null,
          status: {
            configured: true,
            provider: "serpapi-google-shopping-in",
            providerLabel: "SerpApi Google Shopping (India · INR)",
            envVarName: "SERPAPI_API_KEY",
            status: "live_verified",
            freeTierNote: "250 free/mo",
            message: "ok",
            setupSteps: [],
          },
        };
      },
    });

    expect(liveCalls).toBe(1);
    expect(res.meta.engineUsed).toBe("ollama-live");
    expect(res.meta.rejectedToolCalls).toBe(2);
    expect(res.meta.modelNoteVerified).toBe(true);
    expect(res.liveListings).toHaveLength(1);
    expect(res.liveListings?.[0]?.verificationStatus).toBe("unverified_live");
  });

  it("flags anomalous accessory/outlier live prices honestly", () => {
    const listings = normalizeSerpApiShoppingResults({
      shopping_results: [
        {
          product_id: "case-1",
          title: "Samsung Galaxy A55 Silicone Back Cover Case",
          source: "ExampleMart",
          link: "https://example.com/case",
          extracted_price: 299,
        },
        {
          product_id: "low-1",
          title: "Samsung Galaxy A55 5G Smartphone",
          source: "ShadySeller",
          link: "https://example.com/a55",
          extracted_price: 999,
        },
      ],
    });
    expect(listings[0]?.notes.some((n) => /anomalous listing type/i.test(n))).toBe(true);
    expect(listings[1]?.notes.some((n) => /price anomaly/i.test(n))).toBe(true);
  });

  it("flags statistical high/low outlier prices against median snippet price", () => {
    const listings = normalizeSerpApiShoppingResults({
      shopping_results: [
        {
          product_id: "1",
          title: "Phone A",
          source: "Store1",
          link: "https://example.com/1",
          extracted_price: 28949,
        },
        {
          product_id: "2",
          title: "Phone B",
          source: "Store2",
          link: "https://example.com/2",
          extracted_price: 29999,
        },
        {
          product_id: "3",
          title: "Phone C",
          source: "Store3",
          link: "https://example.com/3",
          extracted_price: 102572,
        },
      ],
    });
    expect(listings[2]?.notes.some((n) => /2× the median/i.test(n))).toBe(true);
  });

  it("verifyLiveNumbers hides invented INR values", () => {
    expect(verifyLiveNumbers("Snippet lists ₹30,999 with free shipping.", [sampleListing])).toBe(
      true,
    );
    expect(verifyLiveNumbers("Huge deal at ₹15,000!", [sampleListing])).toBe(false);
  });
});
