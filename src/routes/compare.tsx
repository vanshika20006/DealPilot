import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  GitCompareArrows,
  Check,
  X,
  ShieldCheck,
  Sparkles,
  Tag,
  AlertTriangle,
} from "lucide-react";
import { Shell, PageTitle, DeviceArt, money } from "@/components/dealpilot";
import { ComparePriceChart, type CompareChartRow } from "@/components/compare-chart";
import { CatalogSource } from "@/components/save-status";
import { catalogQuery } from "@/hooks/use-supabase";
import { fixtureCatalog } from "@/lib/dealpilot/catalog";
import {
  calculateEffectivePrice,
  defaultConstraints,
  validateOffers,
} from "@/lib/dealpilot/engine";
import { pageHead } from "@/lib/dealpilot/meta";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/compare")({
  validateSearch: (s: Record<string, unknown>): { product?: string; payment?: string } => ({
    ...(typeof s["product"] === "string" ? { product: s["product"] } : {}),
    ...(typeof s["payment"] === "string" ? { payment: s["payment"] } : {}),
  }),
  head: () =>
    pageHead(
      "Compare Offers",
      "Compare exact product variants with validated simulated store offers.",
    ),
  component: Compare,
});

function Compare() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const catalog = useQuery(catalogQuery);
  const { products, offers } = catalog.data ?? fixtureCatalog;
  const product =
    products.find((p) => p.id === search.product) ??
    products.find((p) => p.id === "samsung-a55") ??
    products[0]!;
  const payment = search.payment ?? "Any payment";
  const list = offers.filter((o) => o.productId === product.id);
  const valid = validateOffers(list, product, {
    ...defaultConstraints,
    category: product.category,
    budget: null,
    payment,
  });
  const ranked = [...valid.accepted].sort(
    (a, b) =>
      calculateEffectivePrice(a, payment).effective - calculateEffectivePrice(b, payment).effective,
  );
  const winner = ranked[0];
  const winnerPrice = winner ? calculateEffectivePrice(winner, payment) : null;
  const maxListed = list.reduce((m, o) => Math.max(m, o.price ?? 0), 0);
  const bestSavings = winnerPrice && maxListed ? Math.max(0, maxListed - winnerPrice.effective) : 0;

  const chartRows: CompareChartRow[] = list.map((o) => {
    const price = calculateEffectivePrice(o, payment);
    const reject = valid.rejected.find((r) => r.offer.id === o.id);
    return {
      offer: o,
      price,
      excluded: Boolean(reject),
      reasons: reject?.reasons ?? [],
      winner: winner?.id === o.id,
    };
  });

  return (
    <Shell>
      <PageTitle
        eyebrow="SAME PRODUCT. THE COMPLETE PRICE."
        title="Compare the offer, not just the sticker."
        description="Shipping, eligibility, and cashback — nothing gets lost in the fine print."
      />
      <div className="compare-controls">
        <Select
          value={product.id}
          onValueChange={(nextProduct) => {
            void navigate({ to: ".", search: { ...search, product: nextProduct } });
          }}
        >
          <SelectTrigger aria-label="Product to compare">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {products.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={payment}
          onValueChange={(nextPayment) => {
            void navigate({ to: ".", search: { ...search, payment: nextPayment } });
          }}
        >
          <SelectTrigger aria-label="Payment method">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="Any payment">Any payment</SelectItem>
            <SelectItem value="HDFC">HDFC card</SelectItem>
          </SelectContent>
        </Select>
      </div>

      <section className="compare-product">
        <DeviceArt product={product} />
        <div className="compare-product-info">
          <span className="best-badge">
            <ShieldCheck size={12} />
            Exact variant comparison
          </span>
          <h2>{product.name}</h2>
          <p>
            {product.variant} · {product.features.join(" · ")}
          </p>
          <small>
            {list.length} fictional stores · Simulated fixture v1 · December 30, 2026, 10:00 UTC
          </small>
        </div>
        {winner && winnerPrice && (
          <div className="compare-winner-card">
            <span className="eyebrow">BEST ELIGIBLE OFFER</span>
            <strong>{winner.store}</strong>
            <div className="compare-winner-nums">
              <span>
                <small>Payable today</small>
                <b>{money(winnerPrice.payable)}</b>
              </span>
              <span>
                <small>Effective cost</small>
                <b className="success-text">{money(winnerPrice.effective)}</b>
              </span>
            </div>
            {bestSavings > 0 && (
              <span className="savings-pill">
                <Tag size={10} />
                Saves up to {money(bestSavings)} vs highest listed
              </span>
            )}
          </div>
        )}
      </section>

      <div className="metric-grid compare-summary-grid">
        <div className="metric-card">
          <div>
            Winning store <Sparkles size={15} />
          </div>
          <strong>{winner?.store ?? "None"}</strong>
          <small>{winner ? "Lowest eligible effective cost" : "No eligible offers"}</small>
        </div>
        <div className="metric-card">
          <div>
            Payable today <ShieldCheck size={15} />
          </div>
          <strong>{winnerPrice ? money(winnerPrice.payable) : "—"}</strong>
          <small>Used for budget validation</small>
        </div>
        <div className="metric-card">
          <div>
            Effective cost <Tag size={15} />
          </div>
          <strong className="success-text">
            {winnerPrice ? money(winnerPrice.effective) : "—"}
          </strong>
          <small>Includes eventual cashback</small>
        </div>
        <div className="metric-card">
          <div>
            Excluded offers <AlertTriangle size={15} />
          </div>
          <strong>{valid.rejected.length}</strong>
          <small>
            {valid.accepted.length} of {list.length} offers verified
          </small>
        </div>
      </div>

      <ComparePriceChart rows={chartRows} />

      <section className="table-panel">
        <div className="panel-title">
          <div>
            <h2>Store offers</h2>
            <p>Active payment filter: {payment}</p>
          </div>
          <div className="panel-badges">
            <CatalogSource source={catalog.data?.source} />
            <span className="neutral-badge">SIMULATED — NOT LIVE PRICES</span>
          </div>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                <th>Store / status</th>
                <th>Listed price</th>
                <th>Shipping</th>
                <th>Coupon</th>
                <th>Card discount</th>
                <th>Payable today</th>
                <th>Cashback later</th>
                <th>Effective cost</th>
              </tr>
            </thead>
            <tbody>
              {list.map((o) => {
                const price = calculateEffectivePrice(o, payment);
                const reject = valid.rejected.find((r) => r.offer.id === o.id);
                const isWinner = !reject && winner?.id === o.id;
                return (
                  <tr
                    key={o.id}
                    className={reject ? "excluded-row" : isWinner ? "winning-row" : ""}
                  >
                    <td>
                      <div className="store-cell">
                        <strong>{o.store}</strong>
                        {isWinner && (
                          <span className="best-badge">
                            <Sparkles size={10} />
                            Best
                          </span>
                        )}
                      </div>
                      <small className={reject ? "danger-text" : "success-text"}>
                        {reject ? (
                          <>
                            <X size={12} />
                            {reject.reasons.join(", ")}
                          </>
                        ) : (
                          <>
                            <Check size={12} />
                            In stock · Exact variant
                          </>
                        )}
                      </small>
                    </td>
                    <td className="mono-num">{money(o.price ?? 0)}</td>
                    <td className="mono-num">
                      {o.shipping ? money(o.shipping) : <span className="muted-label">Free</span>}
                    </td>
                    <td className="mono-num">
                      {price.coupon > 0 ? (
                        <span className="discount-val">−{money(price.coupon)}</span>
                      ) : (
                        money(0)
                      )}
                      <small>
                        Min {money(o.couponMin)}
                        <br />
                        Expires Jan 31, 2027
                      </small>
                    </td>
                    <td className="mono-num">
                      {price.cardDiscount > 0 ? (
                        <span className="discount-val">−{money(price.cardDiscount)}</span>
                      ) : (
                        money(0)
                      )}
                      <small>
                        {o.card
                          ? payment === o.card
                            ? "Eligible HDFC card"
                            : "HDFC required — not applied"
                          : "No card requirement"}
                      </small>
                    </td>
                    <td className="mono-num">
                      <strong>{money(price.payable)}</strong>
                    </td>
                    <td className="mono-num">
                      {price.cashback > 0 ? (
                        <span className="discount-val">−{money(price.cashback)}</span>
                      ) : (
                        money(0)
                      )}
                    </td>
                    <td className="mono-num">
                      {reject ? (
                        <span className="fail-badge">Excluded</span>
                      ) : (
                        <strong className="success-text">{money(price.effective)}</strong>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      <div className="notice">
        <ShieldCheck size={18} />
        <div>
          <strong>Payable today is your budget check.</strong>
          <p>
            Cashback is an eventual benefit, never money off at checkout. Coupons and eligible card
            discounts are applied once; stock and exact variant are verified before ranking.
          </p>
        </div>
      </div>
      <section className="trust-panel">
        <span className="trust-icon">
          <GitCompareArrows size={20} />
        </span>
        <div>
          <h3>No checkout. No financial commitments.</h3>
          <p>
            This prototype compares simulated offers only. Authorized live providers can be added
            later.
          </p>
        </div>
      </section>
    </Shell>
  );
}
