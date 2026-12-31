import { AlertTriangle, ExternalLink, Clock, Store, HelpCircle } from "lucide-react";
import type { LiveListing } from "@/lib/dealpilot/types";

const formatInr = (n: number) => `₹${n.toLocaleString("en-IN")}`;
const formatTime = (iso: string) => {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  } catch {
    return iso;
  }
};

export function LiveListingCard({ listing }: { listing: LiveListing }) {
  return (
    <article className="product-card live-card">
      <div className="live-card-media">
        {listing.thumbnail ? (
          <img
            src={listing.thumbnail}
            alt={listing.title}
            loading="lazy"
            referrerPolicy="no-referrer"
          />
        ) : (
          <div className="live-media-placeholder" aria-hidden="true">
            <Store size={34} strokeWidth={1.4} />
          </div>
        )}
        <span className="warn-badge live-card-badge">
          <AlertTriangle size={11} />
          Unverified live listing
        </span>
      </div>
      <div className="product-card-body">
        <div className="product-top">
          <span className="store-pill">{listing.merchant}</span>
          <span className="small-text">{listing.currency}</span>
        </div>
        <h3 className="live-card-title">{listing.title}</h3>
        <p className="variant">Variant: {listing.variant ?? "Unconfirmed from listing title"}</p>

        <div className="price-row">
          <div>
            <small>Listed price (snippet)</small>
            <strong>{listing.price !== null ? formatInr(listing.price) : "Unknown"}</strong>
          </div>
          <div className="effective">
            <small>Effective cost</small>
            <b className="muted-label">Not verified</b>
          </div>
        </div>

        <dl className="live-provenance-grid">
          <div>
            <dt>Stock</dt>
            <dd>
              <HelpCircle size={12} />
              {listing.inStock === null ? "Unknown" : listing.inStock ? "In stock" : "Out of stock"}
            </dd>
          </div>
          <div>
            <dt>Shipping</dt>
            <dd>
              {listing.shipping !== null
                ? listing.shipping === 0
                  ? "Free"
                  : formatInr(listing.shipping)
                : (listing.shippingText ?? "Unknown")}
            </dd>
          </div>
          <div>
            <dt>Coupon</dt>
            <dd>{listing.coupon !== null ? formatInr(listing.coupon) : "Unknown"}</dd>
          </div>
          <div>
            <dt>Fetched</dt>
            <dd>
              <Clock size={12} />
              {formatTime(listing.fetchedAt)}
            </dd>
          </div>
        </dl>

        {listing.notes
          .filter((n) => /anomal|requested storage unconfirmed/i.test(n))
          .map((warn, i) => (
            <p className="live-anomaly-note" key={i}>
              <AlertTriangle size={12} />
              <span>{warn}</span>
            </p>
          ))}

        <a
          className="compare-button"
          href={listing.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open merchant source
          <ExternalLink size={14} />
        </a>
        <div className="source-note">Source: {listing.provider} · verify before checkout</div>
      </div>
    </article>
  );
}
