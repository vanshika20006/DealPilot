import { z } from "zod";
import { httpUrlSchema, liveListingListSchema } from "./schemas";
import type { LiveListing, LiveProviderStatus } from "./types";

const SERPAPI_ENDPOINT = "https://serpapi.com/search.json";
const ENV_KEY_NAME = "SERPAPI_API_KEY";

const serpShoppingItemSchema = z.object({
  position: z.number().optional(),
  product_id: z.string().optional(),
  title: z.string().min(1),
  source: z.string().optional(),
  product_link: z.string().optional(),
  link: z.string().optional(),
  price: z.string().optional(),
  extracted_price: z.number().finite().nonnegative().optional(),
  delivery: z.string().optional(),
  thumbnail: z.string().optional(),
});

const serpResponseSchema = z.object({
  search_metadata: z
    .object({
      status: z.string().optional(),
    })
    .optional(),
  shopping_results: z.array(z.unknown()).default([]),
  error: z.string().optional(),
});

function readApiKey(): string | undefined {
  if (typeof process !== "undefined" && process.env && ENV_KEY_NAME in process.env) {
    const val = process.env[ENV_KEY_NAME];
    return typeof val === "string" && val.trim() ? val.trim() : undefined;
  }
  return undefined;
}

export function getLiveProviderStatus(options: { apiKey?: string } = {}): LiveProviderStatus {
  const key = options.apiKey ?? readApiKey();
  const setupSteps = [
    "Register for a free SerpApi developer key (250 searches/month, no paid subscription required).",
    `Set ${ENV_KEY_NAME} in your local server environment (never commit it or add it to browser code).`,
    "Restart the local dev server so the server-only adapter reads the environment variable.",
    "Run a live search in DealPilot — status only becomes Live Verified after a real API response passes.",
  ];

  if (!key) {
    return {
      configured: false,
      provider: "serpapi-google-shopping-in",
      providerLabel: "SerpApi Google Shopping (India · INR)",
      envVarName: ENV_KEY_NAME,
      status: "not_configured",
      freeTierNote:
        "250 free searches/month (no card required). Alternative: SearchAPI.io (100 free) or Amazon Creators API (10 sales/30d).",
      message: `Not configured. Set ${ENV_KEY_NAME} on the server to enable permitted India/INR search; demo fixtures remain active.`,
      setupSteps,
    };
  }

  return {
    configured: true,
    provider: "serpapi-google-shopping-in",
    providerLabel: "SerpApi Google Shopping (India · INR)",
    envVarName: ENV_KEY_NAME,
    status: "configured_unverified",
    freeTierNote:
      "250 free searches/month. Live connection is confirmed only after a real search succeeds.",
    message: `${ENV_KEY_NAME} is present on the server. Run a live search to verify connectivity.`,
    setupSteps,
  };
}

/**
 * Extracts explicit RAM/storage variant tokens if unmistakably present in the listing title.
 * Never guesses or invents a variant when absent.
 */
function extractVariant(title: string): string | null {
  const ramStorage = title.match(
    /\b(\d{1,2})\s*GB\s*(?:RAM\s*)?(?:[/,|+-]\s*)(\d{2,4})\s*(GB|TB)\b/i,
  );
  if (ramStorage?.[1] && ramStorage[2] && ramStorage[3]) {
    return `${ramStorage[1]} GB / ${ramStorage[2]} ${ramStorage[3].toUpperCase()}`;
  }
  const storageOnly = title.match(/\b(64|128|256|512)\s*GB\b|\b(1|2)\s*TB\b/i);
  if (storageOnly?.[0]) {
    return storageOnly[0].replace(/\s+/g, " ").toUpperCase();
  }
  return null;
}

/**
 * Parses delivery/shipping strings strictly:
 * - "Free delivery" / "Free shipping" -> 0
 * - Explicit INR fee (e.g. "₹199 shipping") -> numeric amount
 * - Ambiguous or missing text -> null (unknown)
 */
function parseShipping(delivery: string | undefined): {
  shipping: number | null;
  shippingText: string | null;
} {
  const text = delivery?.trim() ?? "";
  if (!text) return { shipping: null, shippingText: null };
  if (/free\s+(?:delivery|shipping)/i.test(text) && !/on\s+orders?\s+over|above|₹/i.test(text)) {
    return { shipping: 0, shippingText: text };
  }
  const feeMatch = text.match(/₹\s*([\d,]+(?:\.\d+)?)/);
  if (feeMatch?.[1] && !/over|above|minimum/i.test(text)) {
    const val = Math.round(Number(feeMatch[1].replaceAll(",", "")));
    if (Number.isFinite(val) && val >= 0) return { shipping: val, shippingText: text };
  }
  return { shipping: null, shippingText: text };
}

function detectPriceAnomaly(title: string, price: number | null): string | null {
  if (price === null) return null;
  if (
    /\b(?:case|cover|tempered|screen\s*guard|charger|cable|adapter|dummy|toy|refurbished|renewed|pre-?owned|used)\b/i.test(
      title,
    )
  ) {
    return "Anomalous listing type: title suggests an accessory, refurbished, or pre-owned item — not a new device.";
  }
  if (
    /\b(?:phone|smartphone|5g|iphone|galaxy|pixel|oneplus|redmi|moto|realme|vivo)\b/i.test(title) &&
    price < 3000
  ) {
    return `Price anomaly (₹${price.toLocaleString("en-IN")}): unusually low for a smartphone; verify it is not a case, part, or EMI figure.`;
  }
  if (/\b(?:laptop|macbook|notebook|vivobook|ideapad)\b/i.test(title) && price < 10000) {
    return `Price anomaly (₹${price.toLocaleString("en-IN")}): unusually low for a laptop; verify it is not an accessory, part, or EMI figure.`;
  }
  return null;
}

/**
 * Normalizes a raw SerpApi `shopping_results` payload into provenance-preserving LiveListing rows.
 * Every live search snippet is explicitly marked `unverified_live` with unknown stock/coupon terms.
 */
export function normalizeSerpApiShoppingResults(
  raw: unknown,
  fetchedAt = new Date().toISOString(),
): LiveListing[] {
  const parsed = serpResponseSchema.parse(raw);
  if (parsed.error) {
    throw new Error(
      /quota|rate limit|run out|searches left/i.test(parsed.error)
        ? "SerpApi free quota or rate limit exceeded."
        : "SerpApi returned an error response.",
    );
  }
  const listings: LiveListing[] = [];

  for (let i = 0; i < Math.min(50, parsed.shopping_results.length); i++) {
    const itemParsed = serpShoppingItemSchema.safeParse(parsed.shopping_results[i]);
    if (!itemParsed.success) continue;
    const item = itemParsed.data;
    const rawUrl = item.product_link ?? item.link ?? "";
    const urlCheck = httpUrlSchema.safeParse(rawUrl);
    if (!urlCheck.success) continue;

    const thumbCheck = item.thumbnail ? httpUrlSchema.safeParse(item.thumbnail) : null;
    const price =
      typeof item.extracted_price === "number" && Number.isFinite(item.extracted_price)
        ? Math.round(item.extracted_price)
        : null;
    const variant = extractVariant(item.title);
    const { shipping, shippingText } = parseShipping(item.delivery);

    const notes: string[] = [
      "Real-time stock is unknown from shopping search snippets.",
      "Coupons, bank card offers, and cashback terms are not verified.",
    ];
    const anomaly = detectPriceAnomaly(item.title, price);
    if (anomaly) notes.push(anomaly);
    if (!variant) notes.push("Exact RAM/storage variant could not be confirmed from title.");
    if (shipping === null) notes.push("Shipping fee could not be confirmed deterministically.");
    if (price === null) notes.push("Numeric INR price was missing in provider response.");

    listings.push({
      id: item.product_id || `live-${i}`,
      title: item.title.slice(0, 400),
      merchant: (item.source?.trim() || "Unknown merchant").slice(0, 160),
      sourceUrl: urlCheck.data,
      fetchedAt,
      variant,
      price,
      currency: "INR",
      inStock: null,
      shipping,
      shippingText: shippingText ? shippingText.slice(0, 240) : null,
      coupon: null,
      couponTerms: null,
      thumbnail: thumbCheck?.success ? thumbCheck.data : null,
      provider: "serpapi-google-shopping-in",
      verificationStatus: "unverified_live",
      notes,
    });
  }

  // Statistical high-outlier pass (e.g., international reseller markup like ₹1,02,572 vs ₹28,949 median).
  const numericPrices = listings
    .map((l) => l.price)
    .filter((p): p is number => p !== null && p > 0)
    .sort((a, b) => a - b);
  if (numericPrices.length >= 3) {
    const mid = numericPrices[Math.floor(numericPrices.length / 2)]!;
    for (const l of listings) {
      if (l.price !== null && l.price > mid * 2) {
        l.notes.push(
          `Price anomaly (₹${l.price.toLocaleString("en-IN")}): more than 2× the median snippet price (₹${mid.toLocaleString("en-IN")}); likely a reseller markup or different variant.`,
        );
      } else if (l.price !== null && l.price < mid * 0.5) {
        l.notes.push(
          `Price anomaly (₹${l.price.toLocaleString("en-IN")}): under half the median snippet price (₹${mid.toLocaleString("en-IN")}); verify condition, variant, and seller legitimacy.`,
        );
      }
    }
  }

  return liveListingListSchema.parse(listings);
}

export interface LiveSearchResult {
  listings: LiveListing[];
  status: LiveProviderStatus;
  fetchedAt: string | null;
  error: string | null;
}

/**
 * Server-only live shopping search via SerpApi Google Shopping India (INR).
 * Never fabricates live results when unconfigured or when the API fails.
 */
export async function searchLiveShoppingIndia(
  query: string,
  options: { apiKey?: string; fetchImpl?: typeof fetch; timeoutMs?: number; limit?: number } = {},
): Promise<LiveSearchResult> {
  const apiKey = options.apiKey ?? readApiKey();
  const baseStatus = getLiveProviderStatus(apiKey ? { apiKey } : {});
  if (!apiKey) {
    return {
      listings: [],
      status: baseStatus,
      fetchedAt: null,
      error: null,
    };
  }

  const cleanQuery = query.trim();
  if (!cleanQuery || cleanQuery.length > 300) {
    return {
      listings: [],
      status: {
        ...baseStatus,
        status: "error",
        message: "Live search query must be 1–300 characters.",
      },
      fetchedAt: null,
      error: "Live search query must be 1–300 characters.",
    };
  }

  const url = new URL(SERPAPI_ENDPOINT);
  url.searchParams.set("engine", "google_shopping");
  url.searchParams.set("gl", "in");
  url.searchParams.set("hl", "en");
  url.searchParams.set("currency", "INR");
  url.searchParams.set("q", cleanQuery);
  url.searchParams.set("api_key", apiKey);

  const fetchImpl = options.fetchImpl ?? fetch;
  const signal = AbortSignal.timeout(options.timeoutMs ?? 8000);
  const fetchedAt = new Date().toISOString();

  try {
    const response = await fetchImpl(url.toString(), {
      method: "GET",
      headers: { accept: "application/json" },
      signal,
    });
    if (!response.ok) {
      const errorMsg =
        response.status === 401 || response.status === 403
          ? "Live API key was rejected by SerpApi."
          : response.status === 429
            ? "SerpApi monthly free quota or rate limit exceeded."
            : `SerpApi returned HTTP ${response.status}.`;
      return {
        listings: [],
        status: { ...baseStatus, status: "error", message: errorMsg },
        fetchedAt: null,
        error: errorMsg,
      };
    }
    const rawJson = await response.json();
    const normalized = normalizeSerpApiShoppingResults(rawJson, fetchedAt).slice(
      0,
      Math.min(options.limit ?? 12, 25),
    );
    return {
      listings: normalized,
      status: {
        ...baseStatus,
        status: "live_verified",
        message: `Live request succeeded (${normalized.length} unverified listings returned from India Google Shopping).`,
      },
      fetchedAt,
      error: null,
    };
  } catch (error) {
    const message =
      signal.aborted ||
      (typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error.name === "TimeoutError" || error.name === "AbortError"))
        ? "Live shopping request timed out."
        : error instanceof z.ZodError
          ? "SerpApi response failed schema validation."
          : error instanceof Error &&
              /^SerpApi (free quota or rate limit exceeded|returned an error response)\.$/.test(
                error.message,
              )
            ? error.message
            : "Live shopping provider network or response error.";
    return {
      listings: [],
      status: { ...baseStatus, status: "error", message },
      fetchedAt: null,
      error: message,
    };
  }
}
