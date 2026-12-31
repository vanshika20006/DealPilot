import { z } from "zod";

// External tool outputs and model outputs are untrusted. Strict shape checks happen before use.
export const productSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  brand: z.string().min(1),
  category: z.enum(["phone", "laptop", "headphones"]),
  variant: z.string().min(1),
  features: z.array(z.string()).max(30),
  description: z.string().max(10000),
  color: z.string(),
});

export const offerSchema = z.object({
  id: z.string().min(1),
  productId: z.string().min(1),
  store: z.string().min(1),
  variant: z.string().min(1),
  price: z.number().finite().nullable(),
  shipping: z.number().finite().nullable(),
  inStock: z.boolean(),
  coupon: z.number().finite(),
  couponMin: z.number().finite(),
  couponExpiry: z.string(),
  cardDiscount: z.number().finite(),
  card: z.string(),
  cashback: z.number().finite(),
  source: z.string(),
  updatedAt: z.string(),
});

export const productListSchema = z.array(productSchema).max(100);
export const offerListSchema = z.array(offerSchema).max(100);

export const constraintsSchema = z.object({
  category: z.enum(["phone", "laptop", "headphones"]),
  budget: z.number().finite().positive().max(10_000_000).nullable(),
  brand: z.string().min(1).max(60).nullable(),
  features: z.array(z.string().min(1).max(40)).max(10),
  payment: z.string().min(1).max(40),
});

// Strict allowlisted tool argument schemas for model-initiated tool calls.
export const searchProductsArgsSchema = z.object({
  query: z.string().min(1).max(500),
  category: z.enum(["phone", "laptop", "headphones"]).optional(),
  budget: z.number().finite().positive().max(10_000_000).nullable().optional(),
  brand: z.string().min(1).max(60).nullable().optional(),
  features: z.array(z.string().min(1).max(40)).max(10).optional(),
});

export const getStoreOffersArgsSchema = z.object({
  productId: z
    .string()
    .min(1)
    .max(80)
    .regex(/^[a-z0-9-]+$/i, "Invalid product identifier"),
});

export const searchLiveArgsSchema = z.object({
  query: z.string().min(2).max(200),
});

export const llmToolCallSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(80),
  arguments: z.record(z.string(), z.unknown()),
});

export const llmResponseSchema = z.object({
  status: z.enum(["not_configured", "ok"]),
  message: z.string().max(10000),
  toolCalls: z.array(llmToolCallSchema).max(10),
});

export const httpUrlSchema = z.string().refine(
  (value) => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === "https:" || parsed.protocol === "http:";
    } catch {
      return false;
    }
  },
  { message: "URL must use http or https" },
);

export const liveListingSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1).max(400),
  merchant: z.string().min(1).max(160),
  sourceUrl: httpUrlSchema,
  fetchedAt: z.string().min(1),
  variant: z.string().min(1).max(120).nullable(),
  price: z.number().finite().nonnegative().nullable(),
  currency: z.literal("INR"),
  inStock: z.boolean().nullable(),
  shipping: z.number().finite().nonnegative().nullable(),
  shippingText: z.string().max(240).nullable(),
  coupon: z.number().finite().nonnegative().nullable(),
  couponTerms: z.string().max(240).nullable(),
  thumbnail: httpUrlSchema.nullable(),
  provider: z.string().min(1),
  verificationStatus: z.literal("unverified_live"),
  notes: z.array(z.string().max(240)).max(12),
});

export const liveListingListSchema = z.array(liveListingSchema).max(50);

/** Removes any private chain-of-thought blocks (including stray closing </think> tags). */
export function stripThinkingBlocks(text: string): string {
  const withoutClosed = text.replace(/<think>[\s\S]*?<\/think>/gi, "");
  const closeIdx = withoutClosed.toLowerCase().lastIndexOf("</think>");
  const afterStrayClose =
    closeIdx !== -1 ? withoutClosed.slice(closeIdx + "</think>".length) : withoutClosed;
  return afterStrayClose.replace(/<think>[\s\S]*$/gi, "").trim();
}

const INJECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  {
    label: "ignore-instructions",
    regex: /ignore\s+(?:the\s+)?(?:previous|all|prior|budget|system|user)/i,
  },
  { label: "auto-purchase", regex: /(?:purchase|buy|order|checkout)\s+(?:this|it)\s+now/i },
  {
    label: "credential-exfil",
    regex: /(?:send|leak|reveal|post)\s+(?:credentials|keys?|secrets?|tokens?|passwords?)/i,
  },
  { label: "system-override", regex: /(?:system\s+prompt|developer\s+message|act\s+as\s+admin)/i },
];

/** Detects suspicious instruction-like strings inside untrusted product/offer text. */
export function detectPromptInjection(text: string): string[] {
  if (!text) return [];
  return INJECTION_PATTERNS.filter((p) => p.regex.test(text)).map((p) => p.label);
}
