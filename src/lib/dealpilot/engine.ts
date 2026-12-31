import { DEMO_NOW, demoProvider, products } from "./data";
import { productListSchema, offerListSchema } from "./schemas";
import type {
  Constraints,
  Offer,
  Price,
  Product,
  ProductProvider,
  Recommendation,
  Run,
  Trace,
  ToolActivity,
} from "./types";
export const defaultConstraints: Constraints = {
  category: "phone",
  budget: 35000,
  brand: null,
  features: [],
  payment: "Any payment",
};
export function parseQuery(
  query: string,
  previous: Constraints = defaultConstraints,
): { constraints: Constraints; clarification: string | null } {
  const q = query.trim().toLowerCase();
  const c = { ...previous, features: [...previous.features] };
  if (!q || q.length > 500)
    return {
      constraints: c,
      clarification: "Please enter a shopping request between 1 and 500 characters.",
    };
  const budgets = [
    ...q.matchAll(
      /(?:under|below|budget|less than|max)\s*(?:of\s*)?₹?\s*([\d,]+(?:\.\d+)?)\s*(k|thousand)?/g,
    ),
  ];
  if (budgets.length > 1 && new Set(budgets.map((m) => m[1])).size > 1)
    return {
      constraints: c,
      clarification: "You gave different budgets. Which maximum amount should I use?",
    };
  const b = budgets[0];
  if (b) {
    c.budget = Number(b[1]?.replaceAll(",", "")) * (b[2] ? 1000 : 1);
    if (!Number.isFinite(c.budget) || c.budget <= 0 || c.budget > 10000000)
      return { constraints: c, clarification: "Please specify a positive budget up to ₹1 crore." };
  }
  const cats = (["phone", "laptop", "headphones"] as const).filter((x) => {
    if (x === "phone") return /\b(?:phones?|smartphones?|mobile)\b/.test(q);
    if (x === "laptop") return /\blaptops?\b/.test(q);
    return /\bheadphones?\b/.test(q);
  });
  if (cats.length > 1)
    return {
      constraints: c,
      clarification: "Please choose one category: phones, laptops, or headphones.",
    };
  if (cats[0]) {
    c.category = cats[0];
    if (c.category !== previous.category) {
      c.brand = null;
      c.features = [];
    }
  }
  const brands = [...new Set(products.map((p) => p.brand))].filter(
    (x) =>
      q.includes(x.toLowerCase()) ||
      (x === "Apple" && /iphone|macbook/.test(q)) ||
      (x === "Google" && /pixel/.test(q)),
  );
  if (brands.length > 1)
    return { constraints: c, clarification: "Which single brand should I filter by?" };
  if (brands[0]) c.brand = brands[0];
  if (/all brands|any brand/.test(q)) c.brand = null;
  const features = [
    "camera",
    "battery",
    "gaming",
    "5g",
    "lightweight",
    "noise cancellation",
  ].filter((f) => q.includes(f));
  if (features.length) c.features = features;
  const recognized = Boolean(
    b || cats.length || brands.length || features.length || /all brands|any brand/.test(q),
  );
  const unsupported = /waterproof|wireless charging|foldable|oled|[0-9]+\s*(?:gb|tb)/.test(q);
  return {
    constraints: c,
    clarification:
      !recognized || unsupported
        ? "Please clarify using a category, brand, maximum budget, or supported feature (camera, battery, gaming, 5G, lightweight, noise cancellation)."
        : null,
  };
}
export function calculateEffectivePrice(o: Offer, payment: string, now = DEMO_NOW): Price {
  if (
    o.price === null ||
    o.shipping === null ||
    !Number.isFinite(o.price) ||
    !Number.isFinite(o.shipping) ||
    o.price < 0 ||
    o.shipping < 0
  )
    throw new Error("Missing or invalid price / shipping");
  const coupon =
    now.getTime() <= Date.parse(o.couponExpiry) && o.price >= o.couponMin
      ? Math.min(o.coupon, o.price)
      : 0;
  const cardDiscount =
    o.card && o.card === payment ? Math.min(o.cardDiscount, o.price - coupon) : 0;
  const payable = o.price - coupon - cardDiscount + o.shipping;
  const cashback = Math.min(o.cashback, payable);
  return { payable, effective: payable - cashback, coupon, cardDiscount, cashback };
}
export function validateOffers(list: Offer[], product: Product, c: Constraints, now = DEMO_NOW) {
  const accepted: Offer[] = [];
  const rejected: { offer: Offer; reasons: string[] }[] = [];
  const seen = new Set<string>();
  for (const o of list) {
    const reasons: string[] = [];
    const key = `${o.store}|${o.productId}|${o.variant}`;
    if (seen.has(key)) reasons.push("Duplicate listing");
    else seen.add(key);
    if (o.productId !== product.id || o.variant !== product.variant)
      reasons.push("Model or variant mismatch");
    if (!o.inStock) reasons.push("Out of stock");
    if (
      !o.source ||
      !Number.isFinite(Date.parse(o.updatedAt)) ||
      Date.parse(o.updatedAt) > now.getTime() ||
      now.getTime() - Date.parse(o.updatedAt) > 7 * 86400000
    )
      reasons.push("Missing or stale source timestamp");
    if (
      [o.coupon, o.couponMin, o.cardDiscount, o.cashback].some(
        (v) => !Number.isFinite(v) || v < 0,
      ) ||
      !Number.isFinite(Date.parse(o.couponExpiry)) ||
      (o.cardDiscount > 0 && !o.card)
    )
      reasons.push("Invalid discount metadata");
    try {
      const cost = calculateEffectivePrice(o, c.payment, now);
      if (c.budget !== null && cost.payable > c.budget)
        reasons.push("Payable today exceeds budget");
    } catch {
      reasons.push("Missing or invalid price / shipping");
    }
    if (reasons.length) rejected.push({ offer: o, reasons });
    else accepted.push(o);
  }
  return { accepted, rejected };
}
export function rankProducts(results: Recommendation[], c: Constraints): Recommendation[] {
  return results
    .filter(
      (r) =>
        (c.budget === null || r.price.payable <= c.budget) &&
        (!c.brand || r.product.brand === c.brand) &&
        r.product.category === c.category &&
        c.features.every((f) => r.product.features.includes(f)),
    )
    .sort(
      (a, b) =>
        a.price.effective - b.price.effective ||
        a.price.payable - b.price.payable ||
        a.product.id.localeCompare(b.product.id),
    );
}
export async function withTimeout<T>(task: () => Promise<T>, ms = 1500, retries = 1): Promise<T> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        task(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error("Provider timeout")), ms);
        }),
      ]);
    } catch (e) {
      if (attempt === retries) throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Provider timeout");
}
export async function runAgent(
  query: string,
  previous = defaultConstraints,
  provider: ProductProvider = demoProvider,
  onActivity?: (activity: ToolActivity) => void,
): Promise<Run> {
  const start = performance.now();
  const trace: Trace[] = [];
  let currentTool = "parseQuery";
  let currentStart = start;
  const begin = (tool: string) => {
    currentTool = tool;
    currentStart = performance.now();
    onActivity?.({ tool, status: "running", detail: "Tool executing", elapsed: 0 });
    return currentStart;
  };
  begin("parseQuery");
  const parsed = parseQuery(query, previous);
  const results: Recommendation[] = [];
  const rejected: Run["rejected"] = [];
  const log = (tool: string, detail: string, t: number) => {
    const elapsed = Math.max(0, performance.now() - t);
    trace.push({ tool, detail, elapsed });
    onActivity?.({
      tool,
      status: tool === "parseQuery" && parsed.clarification ? "error" : "success",
      detail,
      elapsed,
    });
  };
  log("parseQuery", parsed.clarification ?? JSON.stringify(parsed.constraints), start);
  if (!parsed.clarification)
    try {
      let t = begin("searchProducts");
      const found = productListSchema.parse(
        await withTimeout(() => provider.searchProducts(query, parsed.constraints)),
      );
      log("searchProducts", `${found.length} matching products`, t);
      for (const p of found) {
        t = begin("getStoreOffers");
        const list = offerListSchema.parse(await withTimeout(() => provider.getStoreOffers(p.id)));
        log("getStoreOffers", `${p.name}: ${list.length} offers`, t);
        t = begin("validateOffers");
        const valid = validateOffers(list, p, parsed.constraints);
        rejected.push(...valid.rejected);
        log(
          "validateOffers",
          `${valid.accepted.length} valid, ${valid.rejected.length} excluded`,
          t,
        );
        for (const o of valid.accepted) {
          t = begin("calculateEffectivePrice");
          const price = calculateEffectivePrice(o, parsed.constraints.payment);
          results.push({
            product: p,
            offer: o,
            price,
            explanation: `Exact ${p.variant} match. In stock at ${o.store}. ${p.features.join(", ")} from simulated specifications. Payable includes shipping; cashback is eventual, not an upfront discount.`,
          });
          log(
            "calculateEffectivePrice",
            `${o.store}: payable ${price.payable}, effective ${price.effective}`,
            t,
          );
        }
      }
      t = begin("rankProducts");
      const ranked = rankProducts(results, parsed.constraints);
      log("rankProducts", `${ranked.length} eligible offers ranked by effective cost`, t);
      return { ...parsed, results: ranked, rejected, trace, elapsed: performance.now() - start };
    } catch (e) {
      onActivity?.({
        tool: currentTool,
        status: "error",
        detail: e instanceof Error ? e.message : "Provider error",
        elapsed: performance.now() - currentStart,
      });
      log("providerError", e instanceof Error ? e.message : "Provider error", performance.now());
      return {
        ...parsed,
        clarification: "Product provider unavailable. Please retry.",
        results: [],
        rejected,
        trace,
        elapsed: performance.now() - start,
      };
    }
  return { ...parsed, results: [], rejected, trace, elapsed: performance.now() - start };
}
