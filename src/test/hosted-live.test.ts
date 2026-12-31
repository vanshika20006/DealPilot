import { describe, expect, it, vi } from "vitest";
import { createHostedSearchGuard, runHostedShopping } from "../lib/dealpilot/hosted.server";
import { normalizeHostedQuery } from "../lib/dealpilot/hosted-shared";
import { GroqProvider } from "../lib/dealpilot/groq.server";
import {
  getLiveProviderStatus,
  type LiveSearchResult,
} from "../lib/dealpilot/live-provider.server";
import type { LiveListing } from "../lib/dealpilot/types";

const listing: LiveListing = {
  id: "test",
  title: "Laptop",
  merchant: "Example",
  sourceUrl: "https://example.com/laptop",
  fetchedAt: "2026-01-01T00:00:00Z",
  variant: null,
  price: 40000,
  currency: "INR",
  inStock: null,
  shipping: null,
  shippingText: null,
  coupon: null,
  couponTerms: null,
  thumbnail: null,
  provider: "test",
  verificationStatus: "unverified_live",
  notes: [],
};
const response: LiveSearchResult = {
  listings: [listing],
  fetchedAt: listing.fetchedAt,
  error: null,
  status: getLiveProviderStatus({ apiKey: "fake" }),
};
const cap = { live: true, model: true, modelName: "test-model" };
describe("hosted search", () => {
  it("rejects credentials, contact details and URLs", () => {
    expect(normalizeHostedQuery("  laptop  16GB ")).toBe("laptop 16gb");
    for (const q of [
      "a",
      "https://example.com",
      "abc@example.net",
      "phone 1234567890",
      "api key xyz",
      "x".repeat(141),
    ])
      expect(normalizeHostedQuery(q)).toBeNull();
  });
  it("deduplicates concurrent and cached searches, enforces budget", async () => {
    const search = vi.fn(async () => response);
    const guarded = createHostedSearchGuard({ search, cooldownMs: 0, dailyLimit: 1 });
    await Promise.all([guarded("Laptop"), guarded("laptop")]);
    await guarded("LAPTOP");
    expect(search).toHaveBeenCalledTimes(1);
    expect((await guarded("phone")).error).toContain("allowance");
  });
  it("never substitutes demo listings on unavailable, invalid or failed provider", async () => {
    const search = vi.fn(async () => {
      throw Error("secret text");
    });
    const disabled = await runHostedShopping("laptop", "live", undefined, {
      capabilities: { ...cap, live: false },
      search,
    });
    expect(disabled.liveListings).toEqual([]);
    expect(search).not.toHaveBeenCalled();
    const failed = await runHostedShopping("laptop", "live", undefined, {
      capabilities: cap,
      search,
    });
    expect(failed.liveListings).toEqual([]);
    expect(failed.meta.engineUsed).toBe("live-unavailable");
    expect(failed.meta.fallbackReason).not.toContain("secret text");
  });
  it("validates the exact query, caps model iterations and calls shopping once", async () => {
    const search = vi.fn(async () => response);
    const complete = vi
      .fn()
      .mockResolvedValueOnce({
        status: "ok",
        message: "",
        toolCalls: [{ id: "1", name: "searchLiveShoppingIndia", arguments: { query: "Laptop" } }],
      })
      .mockResolvedValueOnce({ status: "ok", message: "invented price", toolCalls: [] });
    const result = await runHostedShopping("laptop", "live-agent", undefined, {
      capabilities: cap,
      search,
      llm: { complete },
      modelAdmission: () => true,
    });
    expect(search).toHaveBeenCalledExactlyOnceWith("laptop");
    expect(complete).toHaveBeenCalledTimes(2);
    expect(result.meta.engineUsed).toBe("groq-live");
    expect(result.liveListings?.[0]?.price).toBe(40000);
  });
  it("rejects model attempt to change search terms and uses actual original query", async () => {
    const search = vi.fn(async () => response);
    const complete = vi.fn().mockResolvedValue({
      status: "ok",
      message: "",
      toolCalls: [{ id: "2", name: "searchLiveShoppingIndia", arguments: { query: "phone" } }],
    });
    const result = await runHostedShopping("laptop", "live-agent", undefined, {
      capabilities: cap,
      search,
      llm: { complete },
      modelAdmission: () => true,
    });
    expect(search).toHaveBeenCalledExactlyOnceWith("laptop");
    expect(result.meta.engineUsed).toBe("live-api");
  });
  it("Groq adapter returns validated function arguments and hides provider details", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            choices: [
              {
                message: {
                  content: null,
                  tool_calls: [
                    {
                      id: "1",
                      function: {
                        name: "searchLiveShoppingIndia",
                        arguments: '{"query":"laptop"}',
                      },
                    },
                  ],
                },
              },
            ],
          }),
        ),
    );
    const provider = new GroqProvider({ apiKey: "test", fetchImpl });
    expect(
      (await provider.complete([{ role: "user", content: "laptop" }], [])).toolCalls[0]?.arguments,
    ).toEqual({ query: "laptop" });
    const failure = new GroqProvider({
      apiKey: "test",
      fetchImpl: async () => new Response("private", { status: 429 }),
    });
    await expect(failure.complete([], [])).rejects.toThrow("free-tier rate limit");
  });
});

describe("Live listing dedupe and variant guard", () => {
  it("excludes explicit different storage and exact duplicates; flags unknown variants", async () => {
    const matching = { ...listing, title: "Samsung A55 128GB", variant: "128 GB" };
    const duplicate = { ...matching, id: "another" };
    const mismatch = { ...listing, id: "mismatch", title: "Samsung A55 256GB", variant: "256 GB" };
    const unknown = {
      ...listing,
      id: "unknown",
      title: "Samsung A55",
      variant: null,
      price: 10000,
    };
    const result = await runHostedShopping("Samsung A55 128GB", "live", undefined, {
      capabilities: cap,
      search: async () => ({ ...response, listings: [mismatch, duplicate, matching, unknown] }),
    });
    expect(result.liveListings?.map((l) => l.id)).toEqual(["another", "unknown"]);
    expect(result.liveListings?.[1]?.notes.join(" ")).toContain("Requested storage unconfirmed");
  });
});
