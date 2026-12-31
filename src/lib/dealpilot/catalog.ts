import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createCatalogProvider, offers, products } from "./data";
import { offerListSchema, productListSchema } from "./schemas";
import type { Offer, Product, ProductProvider } from "./types";

export interface Catalog {
  source: "supabase" | "fixtures";
  products: Product[];
  offers: Offer[];
}
export const fixtureCatalog: Catalog = { source: "fixtures", products, offers };

const offerRow = z.object({
  id: z.string(),
  product_id: z.string(),
  stores: z.object({ name: z.string() }),
  variant: z.string(),
  price: z.number().nullable(),
  shipping: z.number().nullable(),
  in_stock: z.boolean(),
  coupon: z.number(),
  coupon_min: z.number(),
  coupon_expiry: z.string(),
  card_discount: z.number(),
  card: z.string(),
  cashback: z.number(),
  source: z.string(),
  observed_at: z.string(),
});

/** Reads the simulated catalogue. Throws when it is unreachable, not set up, or empty. */
export async function fetchCatalog(client: SupabaseClient, timeoutMs = 1200): Promise<Catalog> {
  const signal = AbortSignal.timeout(timeoutMs);
  const [p, o] = await Promise.all([
    client
      .from("products")
      .select("id,name,brand,category,variant,features,description,color")
      .order("id")
      .abortSignal(signal),
    client
      .from("offers")
      .select(
        "id,product_id,stores(name),variant,price,shipping,in_stock,coupon,coupon_min,coupon_expiry,card_discount,card,cashback,source,observed_at",
      )
      .order("id")
      .abortSignal(signal),
  ]);
  if (p.error) throw p.error;
  if (o.error) throw o.error;
  const list = productListSchema.parse(p.data);
  if (!list.length || !o.data.length) throw new Error("The product catalogue is empty");
  return {
    source: "supabase",
    products: list,
    offers: offerListSchema.parse(
      z
        .array(offerRow)
        .parse(o.data)
        .map((r) => ({
          id: r.id,
          productId: r.product_id,
          store: r.stores.name,
          variant: r.variant,
          price: r.price,
          shipping: r.shipping,
          inStock: r.in_stock,
          coupon: r.coupon,
          couponMin: r.coupon_min,
          couponExpiry: r.coupon_expiry,
          cardDiscount: r.card_discount,
          card: r.card,
          cashback: r.cashback,
          source: r.source,
          updatedAt: r.observed_at,
        })),
    ),
  };
}

/** Loads the catalogue inside the measured searchProducts step, so its timing stays real. */
export function catalogProvider(load: () => Promise<Catalog>): ProductProvider {
  const provider = async () => {
    const c = await load();
    return createCatalogProvider(c.products, c.offers);
  };
  return {
    searchProducts: async (q, c) => (await provider()).searchProducts(q, c),
    getStoreOffers: async (id) => (await provider()).getStoreOffers(id),
  };
}
