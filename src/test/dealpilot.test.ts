import { describe, expect, it } from "vitest";
import { offers, products } from "@/lib/dealpilot/data";
import {
  calculateEffectivePrice,
  defaultConstraints,
  parseQuery,
  rankProducts,
  runAgent,
  validateOffers,
  withTimeout,
} from "@/lib/dealpilot/engine";
import { evaluationCases, runEvaluations, metrics } from "@/lib/dealpilot/evaluations";
import { productListSchema, offerListSchema } from "@/lib/dealpilot/schemas";
import { UnconfiguredModel } from "@/lib/dealpilot/types";
const p = products[0]!;
const o = offers[0]!;
describe("Pricing and eligibility", () => {
  it("includes shipping and applies coupon, eligible card and cashback exactly once", () => {
    expect(
      calculateEffectivePrice(
        {
          ...o,
          price: 30000,
          shipping: 200,
          coupon: 1000,
          couponMin: 10000,
          card: "HDFC",
          cardDiscount: 1500,
          cashback: 500,
        },
        "HDFC",
      ),
    ).toEqual({
      payable: 27700,
      effective: 27200,
      coupon: 1000,
      cardDiscount: 1500,
      cashback: 500,
    });
  });
  it("does not apply ineligible card discounts", () =>
    expect(
      calculateEffectivePrice({ ...o, card: "HDFC", cardDiscount: 1000 }, "Any payment")
        .cardDiscount,
    ).toBe(0));
  it("does not apply expired coupons", () =>
    expect(
      calculateEffectivePrice({ ...o, coupon: 2000, couponExpiry: "2020-01-01" }, "Any payment")
        .coupon,
    ).toBe(0));
  it("respects coupon minimum", () =>
    expect(
      calculateEffectivePrice({ ...o, coupon: 2000, couponMin: 40000 }, "Any payment").coupon,
    ).toBe(0));
  it("rejects missing prices", () =>
    expect(() => calculateEffectivePrice({ ...o, price: null }, "Any payment")).toThrow());
  it("rejects unknown shipping", () =>
    expect(validateOffers([{ ...o, shipping: null }], p, defaultConstraints).accepted).toHaveLength(
      0,
    ));
  it("does not use cashback to bypass payable-today budget", () =>
    expect(
      validateOffers([{ ...o, price: 36000, cashback: 5000 }], p, defaultConstraints).accepted,
    ).toHaveLength(0));
});
describe("Matching and ranking", () => {
  it("rejects wrong variants", () =>
    expect(
      validateOffers([{ ...o, variant: "6 GB / 64 GB" }], p, defaultConstraints).accepted,
    ).toHaveLength(0));
  it("rejects wrong product IDs", () =>
    expect(
      validateOffers([{ ...o, productId: "other" }], p, defaultConstraints).accepted,
    ).toHaveLength(0));
  it("rejects out of stock", () =>
    expect(validateOffers([{ ...o, inStock: false }], p, defaultConstraints).accepted).toHaveLength(
      0,
    ));
  it("deduplicates identical store listings", () =>
    expect(validateOffers([o, { ...o, id: "dup" }], p, defaultConstraints).accepted).toHaveLength(
      1,
    ));
  it("rejects stale data", () =>
    expect(
      validateOffers([{ ...o, updatedAt: "2020-01-01" }], p, defaultConstraints).accepted,
    ).toHaveLength(0));
  it("ranks eventual effective costs only within constraints", () => {
    const first = {
      product: p,
      offer: o,
      price: { payable: 30000, effective: 28000, coupon: 0, cardDiscount: 0, cashback: 2000 },
      explanation: "",
    };
    const second = { ...first, price: { ...first.price, payable: 29000, effective: 29000 } };
    expect(rankProducts([second, first], defaultConstraints)[0]).toBe(first);
    expect(rankProducts([first], { ...defaultConstraints, brand: "Apple" })).toHaveLength(0);
  });
});
describe("Parser and orchestration", () => {
  it("parses Indian currency, category, features and brand", () => {
    const r = parseQuery("Find a Samsung phone under ₹35,000 with camera and battery");
    expect(r.clarification).toBeNull();
    expect(r.constraints).toMatchObject({
      category: "phone",
      brand: "Samsung",
      budget: 35000,
      features: ["camera", "battery"],
    });
  });
  it("retains filters for follow-up requests", () => {
    const prev = parseQuery("Samsung phone under 35k with camera").constraints;
    expect(parseQuery("Under ₹30,000", prev).constraints).toMatchObject({
      brand: "Samsung",
      budget: 30000,
      features: ["camera"],
    });
  });
  it("asks for clarification on unknown requirements", () =>
    expect(parseQuery("get the perfect one").clarification).not.toBeNull());
  it("asks for clarification for conflicting budgets", () =>
    expect(parseQuery("phone under 30000 under 40000").clarification).not.toBeNull());
  it("asks for clarification on unsupported exact specs", () =>
    expect(parseQuery("phone under 30000 with 256 GB").clarification).not.toBeNull());
  it("runs the full tools without an LLM", async () => {
    const r = await runAgent("Find a phone under ₹35,000 with camera and battery");
    expect(r.results.length).toBeGreaterThan(0);
    expect(r.trace.map((t) => t.tool)).toContain("rankProducts");
    expect(r.results.every((x) => x.price.payable <= 35000)).toBe(true);
  });
  it("bounds retries on provider timeouts", async () => {
    let calls = 0;
    await expect(
      withTimeout(
        () => {
          calls++;
          return new Promise(() => {});
        },
        2,
        1,
      ),
    ).rejects.toThrow("Provider timeout");
    expect(calls).toBe(2);
  });
  it("rejects malformed product and offer outputs", () => {
    expect(() => productListSchema.parse([{ id: "unknown" }])).toThrow();
    expect(() => offerListSchema.parse([{ ...o, inStock: "yes" }])).toThrow();
  });
  it("returns explicitly unconfigured model", async () =>
    expect(await new UnconfiguredModel().complete()).toMatchObject({
      message: "Model not configured",
      toolCalls: [],
    }));
});
describe("Reproducible evaluation suite", () => {
  for (const c of evaluationCases)
    it(`improved matches fixed expectation: ${c.name}`, async () => {
      const results = await runEvaluations([c]);
      expect(results.find((r) => r.strategy === "improved")?.actual).toBe(c.expected);
    });
  it("measures both strategies and reveals baseline failures", async () => {
    const rows = await runEvaluations();
    expect(rows).toHaveLength(28);
    expect(metrics(rows, "improved").accuracy).toBe(100);
    expect(metrics(rows, "baseline").accuracy).toBeLessThan(100);
    expect(rows.every((r) => r.elapsed >= 0 && r.toolCalls > 0)).toBe(true);
  });
});

describe("Observable workflow events", () => {
  it("reports actual starts and results for all executed stages", async () => {
    const events: import("@/lib/dealpilot/types").ToolActivity[] = [];
    const r = await runAgent(
      "Find a phone under ₹35,000 with camera and battery",
      defaultConstraints,
      undefined,
      (e) => events.push(e),
    );
    for (const tool of [
      "parseQuery",
      "searchProducts",
      "getStoreOffers",
      "validateOffers",
      "calculateEffectivePrice",
      "rankProducts",
    ]) {
      expect(events.find((e) => e.tool === tool)?.status).toBe("running");
      expect(events.filter((e) => e.tool === tool).at(-1)?.status).toBe("success");
    }
    expect(events.filter((e) => e.status === "success")).toHaveLength(r.trace.length);
    expect(events.every((e) => e.elapsed >= 0)).toBe(true);
  });
  it("leaves unexecuted tools pending when clarification is needed", async () => {
    const events: import("@/lib/dealpilot/types").ToolActivity[] = [];
    await runAgent("do everything", defaultConstraints, undefined, (e) => events.push(e));
    expect(events.map((e) => e.tool)).toEqual(["parseQuery", "parseQuery"]);
    expect(events.at(-1)?.status).toBe("error");
  });
  it("attributes real provider errors to the executing stage", async () => {
    const events: import("@/lib/dealpilot/types").ToolActivity[] = [];
    await runAgent(
      "phone under 35000",
      defaultConstraints,
      {
        async searchProducts() {
          throw new Error("Provider unavailable");
        },
        async getStoreOffers() {
          return [];
        },
      },
      (e) => events.push(e),
    );
    expect(events.find((e) => e.tool === "searchProducts" && e.status === "error")?.detail).toBe(
      "Provider unavailable",
    );
    expect(events.some((e) => e.tool === "rankProducts")).toBe(false);
  });
});
