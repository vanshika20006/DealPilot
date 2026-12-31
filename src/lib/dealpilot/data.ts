import type { Product, Offer, ProductProvider } from "./types";
export const DEMO_NOW = new Date("2026-12-30T12:00:00Z");
export const stores = ["PixelMart", "TechNest", "GadgetBay", "NovaStore"];
const catalog: [string, string, string, "phone" | "laptop" | "headphones", number, string[]][] = [
  ["samsung-a55", "Samsung Galaxy A55", "Samsung", "phone", 29999, ["camera", "battery", "5g"]],
  ["pixel-8a", "Google Pixel 8a", "Google", "phone", 32999, ["camera", "5g"]],
  ["nothing-2a", "Nothing Phone (2a)", "Nothing", "phone", 23999, ["battery", "5g"]],
  ["oneplus-nord", "OnePlus Nord 4", "OnePlus", "phone", 27999, ["battery", "gaming", "5g"]],
  ["samsung-s23", "Samsung Galaxy S23 FE", "Samsung", "phone", 34999, ["camera", "gaming", "5g"]],
  ["moto-edge", "Motorola Edge 50", "Motorola", "phone", 25999, ["camera", "battery", "5g"]],
  ["redmi-note", "Redmi Note 13 Pro", "Xiaomi", "phone", 21999, ["camera", "battery", "5g"]],
  ["iphone-15", "Apple iPhone 15", "Apple", "phone", 59999, ["camera", "gaming", "5g"]],
  ["vivo-v30", "Vivo V30", "Vivo", "phone", 31999, ["camera", "battery", "5g"]],
  ["realme-12", "Realme 12 Pro", "Realme", "phone", 24999, ["camera", "5g"]],
  ["mac-air", "Apple MacBook Air", "Apple", "laptop", 89999, ["battery", "lightweight"]],
  ["asus-vivo", "ASUS Vivobook 15", "ASUS", "laptop", 44999, ["lightweight"]],
  ["lenovo-ideapad", "Lenovo IdeaPad Slim", "Lenovo", "laptop", 39999, ["battery", "lightweight"]],
  ["sony-wh", "Sony WH-CH720N", "Sony", "headphones", 8999, ["noise cancellation", "battery"]],
  ["jbl-tune", "JBL Tune 770NC", "JBL", "headphones", 5999, ["noise cancellation", "battery"]],
  ["bose-qc", "Bose QuietComfort", "Bose", "headphones", 24999, ["noise cancellation"]],
];
export const products: Product[] = catalog.map(([id, name, brand, category, , features], i) => ({
  id,
  name,
  brand,
  category,
  variant:
    category === "phone"
      ? "8 GB / 128 GB"
      : category === "laptop"
        ? "16 GB / 512 GB"
        : "Black / Standard",
  features,
  description: `Simulated ${name} specification record.`,
  color: ["sage", "lavender", "ink", "peach"][i % 4] ?? "sage",
}));
export const offers: Offer[] = catalog.flatMap(([id, , , , price], i) =>
  stores.map((store, j) => ({
    id: `${id}-${j}`,
    productId: id,
    store,
    variant: products[i]?.variant ?? "",
    price: price + j * 700,
    shipping: j === 2 ? 199 : 0,
    inStock: !(i === 0 && j === 3),
    coupon: j === 1 ? 1200 : 0,
    couponMin: 10000,
    couponExpiry: "2027-01-31T23:59:59Z",
    cardDiscount: j === 2 ? 1500 : 0,
    card: j === 2 ? "HDFC" : "",
    cashback: j === 1 ? 500 : 0,
    source: "Simulated fixture v1",
    updatedAt: "2026-12-30T10:00:00Z",
  })),
);
// Fixture providers perform no network requests and do not interpret description text.
export function createCatalogProvider(products: Product[], offers: Offer[]): ProductProvider {
  return {
    async searchProducts(_query, c) {
      return products.filter(
        (p) =>
          p.category === c.category &&
          (!c.brand || p.brand.toLowerCase() === c.brand.toLowerCase()) &&
          c.features.every((f) => p.features.includes(f)),
      );
    },
    async getStoreOffers(id) {
      return offers.filter((o) => o.productId === id);
    },
  };
}
export const demoProvider = createCatalogProvider(products, offers);
