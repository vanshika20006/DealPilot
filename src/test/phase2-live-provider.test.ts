import { describe, expect, it } from "vitest";
import {
  getLiveProviderStatus,
  normalizeSerpApiShoppingResults,
  searchLiveShoppingIndia,
} from "@/lib/dealpilot/live-provider.server";

describe("Live India/INR shopping provider adapter", () => {
  it("reports honest not_configured status when SERPAPI_API_KEY is absent", async () => {
    const status = getLiveProviderStatus({ apiKey: "" });
    expect(status.configured).toBe(false);
    expect(status.status).toBe("not_configured");
    expect(status.envVarName).toBe("SERPAPI_API_KEY");

    const res = await searchLiveShoppingIndia("Samsung Galaxy A55", { apiKey: "" });
    expect(res.listings).toEqual([]);
    expect(res.status.status).toBe("not_configured");
  });

  it("normalizes mock SerpApi India shopping_results with unverified provenance", () => {
    const mockPayload = {
      search_metadata: { status: "Success" },
      shopping_results: [
        {
          product_id: "gp-1",
          title: "Samsung Galaxy A55 5G (8GB/128GB, Awesome Navy)",
          source: "Croma",
          product_link: "https://www.croma.com/samsung-galaxy-a55",
          price: "₹30,999",
          extracted_price: 30999,
          delivery: "Free delivery",
          thumbnail: "https://example.com/a55.webp",
        },
        {
          product_id: "gp-2",
          title: "Google Pixel 8a Obsidian",
          source: "Flipkart",
          link: "https://www.flipkart.com/pixel-8a",
          price: "₹37,999",
          extracted_price: 37999,
          delivery: "₹99 shipping",
        },
        {
          product_id: "bad-url",
          title: "Malicious listing",
          source: "BadSite",
          link: "javascript:alert(1)",
          extracted_price: 1000,
        },
      ],
    };

    const listings = normalizeSerpApiShoppingResults(mockPayload, "2026-12-31T05:00:00Z");
    expect(listings).toHaveLength(2);

    expect(listings[0]).toMatchObject({
      id: "gp-1",
      merchant: "Croma",
      sourceUrl: "https://www.croma.com/samsung-galaxy-a55",
      fetchedAt: "2026-12-31T05:00:00Z",
      variant: "8 GB / 128 GB",
      price: 30999,
      currency: "INR",
      inStock: null,
      shipping: 0,
      coupon: null,
      verificationStatus: "unverified_live",
    });

    expect(listings[1]).toMatchObject({
      id: "gp-2",
      merchant: "Flipkart",
      variant: null,
      price: 37999,
      inStock: null,
      shipping: 99,
      verificationStatus: "unverified_live",
    });
  });

  it("handles mocked live API success and marks live_verified only after 200 OK", async () => {
    let calledUrl = "";
    const res = await searchLiveShoppingIndia("OnePlus Nord 4", {
      apiKey: "mock-test-key",
      fetchImpl: async (url) => {
        calledUrl = String(url);
        return new Response(
          JSON.stringify({
            shopping_results: [
              {
                product_id: "op-4",
                title: "OnePlus Nord 4 8GB / 256GB",
                source: "Amazon.in",
                product_link: "https://www.amazon.in/dp/example",
                extracted_price: 29999,
                delivery: "Delivery charges vary",
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      },
    });

    expect(calledUrl).toContain("gl=in");
    expect(calledUrl).toContain("currency=INR");
    expect(res.error).toBeNull();
    expect(res.status.status).toBe("live_verified");
    expect(res.listings[0]?.shipping).toBeNull();
    expect(res.listings[0]?.verificationStatus).toBe("unverified_live");
  });

  it("returns explicit error and zero fake results on HTTP 429 or 401", async () => {
    const rateLimited = await searchLiveShoppingIndia("Pixel 8a", {
      apiKey: "mock-test-key",
      fetchImpl: async () => new Response("limit", { status: 429 }),
    });
    expect(rateLimited.listings).toEqual([]);
    expect(rateLimited.status.status).toBe("error");
    expect(rateLimited.error).toMatch(/rate limit|quota/i);

    const unauthorized = await searchLiveShoppingIndia("Pixel 8a", {
      apiKey: "bad-key",
      fetchImpl: async () => new Response("denied", { status: 401 }),
    });
    expect(unauthorized.listings).toEqual([]);
    expect(unauthorized.error).toMatch(/rejected/i);
  });
});

describe("Safe provider failure and partial payload", () => {
  it("classifies timeout without exposing provider exception details", async () => {
    const result = await searchLiveShoppingIndia("Samsung A55", {
      apiKey: "test",
      fetchImpl: async () => {
        throw new DOMException("private URL", "TimeoutError");
      },
    });
    expect(result.error).toBe("Live shopping request timed out.");
    expect(result.listings).toEqual([]);
  });
  it("retains valid products when another item is malformed", () => {
    const rows = normalizeSerpApiShoppingResults({
      shopping_results: [
        { title: "bad", extracted_price: "unknown" },
        {
          title: "Samsung A55 128GB",
          product_link: "https://example.com/product",
          extracted_price: 25000,
        },
      ],
    });
    expect(rows).toHaveLength(1);
  });
});
