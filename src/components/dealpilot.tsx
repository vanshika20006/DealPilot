import { Link, useLocation } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Bot,
  ChevronRight,
  FlaskConical,
  GitCompareArrows,
  Settings2,
  ShieldCheck,
  Sparkles,
  CircleHelp,
  BookOpen,
  Check,
  Moon,
  Sun,
  History,
  Tag,
} from "lucide-react";
import { useEffect, useState, type ReactNode, type CSSProperties } from "react";
import type { Product, Recommendation } from "@/lib/dealpilot/types";
import { HOSTED_DEMO } from "@/lib/dealpilot/deployment";

export const money = (n: number) => `₹${n.toLocaleString("en-IN")}`;

const navItems = [
  { to: "/", label: "Shopping Assistant", short: "Assistant", icon: Bot },
  { to: "/compare", label: "Compare Offers", short: "Compare", icon: GitCompareArrows },
  {
    to: "/evaluations",
    label: "Evaluation Lab",
    short: "Eval Lab",
    icon: FlaskConical,
    count: "14",
  },
  { to: "/history", label: "Saved Activity", short: "Saved", icon: History },
] as const;

const THEME_KEY = "dealpilot-theme";

export function Shell({ children }: { children: ReactNode }) {
  const path = useLocation().pathname;
  const [dark, setDark] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [path]);

  useEffect(() => {
    const saved = (() => {
      try {
        return localStorage.getItem(THEME_KEY);
      } catch {
        return null;
      }
    })();
    const shouldDark =
      saved === "dark" || (saved === null && document.documentElement.classList.contains("dark"));
    document.documentElement.classList.toggle("dark", shouldDark);
    setDark(shouldDark);
  }, []);

  const toggleTheme = () => {
    const next = !dark;
    document.documentElement.classList.toggle("dark", next);
    setDark(next);
    try {
      localStorage.setItem(THEME_KEY, next ? "dark" : "light");
    } catch {
      // Ignore storage errors in restricted browsing contexts.
    }
  };

  const pageLabel =
    path === "/compare"
      ? "Compare Offers"
      : path === "/evaluations"
        ? "Evaluation Lab"
        : path === "/history"
          ? "Saved Activity"
          : path === "/settings"
            ? "Settings"
            : "Shopping Assistant";

  return (
    <div className="app-shell">
      <div className="ambient-backdrop" aria-hidden="true" />
      <aside className="sidebar" aria-label="Primary navigation">
        <Link to="/" className="brand" aria-label="DealPilot home">
          <span className="brand-symbol">
            <img src="/favicon.svg" alt="" width={36} height={36} />
          </span>
          <span className="brand-word">
            DealPilot<span className="brand-dot">.</span>
          </span>
        </Link>
        <div className="workspace-tag">SHOPPING AGENT OS</div>
        <nav>
          {navItems.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              className={`nav-link ${path === item.to ? "active" : ""}`}
            >
              <span className="nav-icon-wrap">
                <item.icon size={18} />
              </span>
              <span className="nav-text">{item.label}</span>
              {"count" in item && item.count && <span className="nav-count">{item.count}</span>}
            </Link>
          ))}
        </nav>
        <div className="sidebar-section">WORKSPACE</div>
        <Link to="/settings" className={`nav-link ${path === "/settings" ? "active" : ""}`}>
          <span className="nav-icon-wrap">
            <Settings2 size={18} />
          </span>
          <span className="nav-text">Settings</span>
        </Link>
        <a className="nav-link" href="/downloads/walkthrough.md" download>
          <span className="nav-icon-wrap">
            <BookOpen size={18} />
          </span>
          <span className="nav-text">Demo walkthrough</span>
          <ArrowUpRight size={14} className="nav-ext" />
        </a>
        <div className="sidebar-bottom">
          <div className="demo-box">
            <div className="demo-box-title">
              <span className="status-dot" />
              Deterministic by design
            </div>
            <p>
              Deterministic pricing and traceable tools.
              <br />
              Transparent, testable tools.
            </p>
            <Link to="/settings">
              Inspect architecture <ChevronRight size={13} />
            </Link>
          </div>
          <div className="profile">
            <div className="avatar brand-avatar" aria-hidden="true">
              <img src="/favicon.svg" alt="" width={34} height={34} />
            </div>
            <div>
              <strong>DealPilot Lab</strong>
              <small>{HOSTED_DEMO ? "Hosted showcase" : "Local + live prototype"}</small>
            </div>
            <CircleHelp size={16} />
          </div>
        </div>
      </aside>
      <div className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <Link to="/" className="mobile-brand" aria-label="DealPilot home">
              <span className="brand-symbol sm">
                <img src="/favicon.svg" alt="" width={28} height={28} />
              </span>
            </Link>
            <span className="crumb-root">Workspace</span>
            <ChevronRight size={14} className="crumb-sep" />
            <span className="crumb-current">{pageLabel}</span>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="theme-toggle"
              onClick={toggleTheme}
              aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
              title={dark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {dark ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <span className="mode-badge">
              <span className="status-dot" />
              <span className="mode-full">
                {HOSTED_DEMO ? "Hosted shopping · check mode" : "Demo default · Local AI optional"}
              </span>
              <span className="mode-short">{HOSTED_DEMO ? "Demo" : "Local AI"}</span>
            </span>
          </div>
        </header>
        <main>
          <div className="page-content" key={path}>
            {children}
          </div>
        </main>
        <footer>
          <div className="footer-left">
            <ShieldCheck size={14} />
            <span>Sample catalog or unverified live listings. No purchases.</span>
          </div>
          <span className="footer-version">DEALPILOT / V1.0</span>
        </footer>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className={`mobile-nav-item ${path === item.to ? "active" : ""}`}
          >
            <item.icon size={18} />
            <span>{item.short}</span>
          </Link>
        ))}
        <Link to="/settings" className={`mobile-nav-item ${path === "/settings" ? "active" : ""}`}>
          <Settings2 size={18} />
          <span>Settings</span>
        </Link>
      </nav>
    </div>
  );
}

export function PageTitle({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="page-title">
      <div>
        <div className="eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

export function DeviceArt({ product }: { product: Product }) {
  return (
    <div className={`device-stage ${product.color}`} aria-hidden="true">
      <span className="art-glow" />
      <span className="art-circle" />
      <span className="art-grid" />
      {product.category === "phone" ? (
        <div className="phone-art">
          <div className="phone-camera">
            <i />
            <i />
            <i />
          </div>
          <span className="phone-logo">
            {product.brand === "Apple"
              ? "●"
              : product.brand === "Google"
                ? "G"
                : product.brand === "Nothing"
                  ? "( )"
                  : product.brand.toUpperCase()}
          </span>
          <div className="phone-front">
            <span className="phone-punch" />
            <div className="screen-orb" />
            <span className="screen-time">12:30</span>
          </div>
        </div>
      ) : product.category === "laptop" ? (
        <div className="laptop-art">
          <div className="laptop-lid">
            <div className="laptop-screen">
              <div className="screen-orb laptop-orb" />
              <span className="laptop-brand">{product.brand.toUpperCase()}</span>
            </div>
          </div>
          <div className="laptop-base">
            <span className="laptop-notch" />
          </div>
        </div>
      ) : (
        <div className="headphone-art">
          <span className="hp-band" />
          <span className="hp-cup hp-left" />
          <span className="hp-cup hp-right" />
          <span className="hp-wave" />
        </div>
      )}
      <span className="art-label">SIMULATED FIXTURE · {product.brand.toUpperCase()}</span>
    </div>
  );
}

export function ProductCard({
  result,
  index,
  onCompare,
}: {
  result: Recommendation;
  index: number;
  onCompare: () => void;
}) {
  const listed = result.offer.price ?? 0;
  const totalSavings = Math.max(0, listed + (result.offer.shipping ?? 0) - result.price.effective);
  const ratio = result.price.payable
    ? Math.min(100, (result.price.effective / result.price.payable) * 100)
    : 0;

  return (
    <article
      className={`product-card ${index === 0 ? "is-winner" : ""}`}
      style={{ "--card-index": index } as CSSProperties}
    >
      <div className="card-stage-wrap">
        <DeviceArt product={result.product} />
        <span className="rank-chip">#{index + 1}</span>
      </div>
      <div className="product-card-body">
        <div className="product-top">
          <span className={index === 0 ? "best-badge" : "neutral-badge"}>
            {index === 0 ? (
              <>
                <Sparkles size={11} />
                Best value
              </>
            ) : (
              <>
                <ShieldCheck size={11} />
                Verified offer
              </>
            )}
          </span>
          <span className="store-pill">{result.offer.store}</span>
        </div>
        <h3>{result.product.name}</h3>
        <p className="variant">{result.product.variant}</p>
        <div className="feature-row">
          {result.product.features.slice(0, 3).map((f) => (
            <span key={f}>
              <Check size={11} />
              {f}
            </span>
          ))}
        </div>
        <div className="price-row">
          <div>
            <small>Payable today</small>
            <strong>{money(result.price.payable)}</strong>
          </div>
          <div className="effective">
            <small>Effective cost</small>
            <b>{money(result.price.effective)}</b>
          </div>
        </div>
        <div className="price-visual-wrap">
          <div className="price-visual" aria-hidden="true">
            <span />
            <span style={{ width: `${ratio}%` }} />
          </div>
          {totalSavings > 0 && (
            <span className="savings-pill">
              <Tag size={10} />
              Save {money(totalSavings)}
            </span>
          )}
        </div>
        <div className="offer-eligibility">
          <span className="elig-ok">
            <ShieldCheck size={12} />
            Exact variant · In stock
          </span>
          <span className="elig-src">Simulated offer</span>
        </div>
        <details className="price-breakdown">
          <summary>Effective price breakdown</summary>
          <dl>
            <div>
              <dt>Listed price</dt>
              <dd>{money(listed)}</dd>
            </div>
            <div>
              <dt>Shipping</dt>
              <dd>+ {money(result.offer.shipping ?? 0)}</dd>
            </div>
            <div>
              <dt>Applied coupon</dt>
              <dd>− {money(result.price.coupon)}</dd>
            </div>
            <div>
              <dt>Eligible card discount</dt>
              <dd>− {money(result.price.cardDiscount)}</dd>
            </div>
            <div className="bd-subtotal">
              <dt>Payable today</dt>
              <dd>{money(result.price.payable)}</dd>
            </div>
            <div>
              <dt>Cashback later</dt>
              <dd>− {money(result.price.cashback)}</dd>
            </div>
            <div className="bd-total">
              <dt>Effective cost</dt>
              <dd>{money(result.price.effective)}</dd>
            </div>
          </dl>
        </details>
        <div className="cashback-note">
          {result.price.cashback
            ? `${money(result.price.cashback)} eventual cashback (post-purchase)`
            : "Shipping included · no deferred cashback"}
        </div>
        <button type="button" className="compare-button" onClick={onCompare}>
          Compare store offers
          <ArrowUpRight size={15} />
        </button>
        <details className="recommendation-evidence">
          <summary>Why this recommendation?</summary>
          <p>{result.explanation}</p>
        </details>
        <div className="source-note">Simulated fixture v1 · Dec 30, 2026, 10:00 UTC</div>
      </div>
    </article>
  );
}

export function ProductCardSkeleton({ index = 0 }: { index?: number }) {
  return (
    <div
      className="product-card skeleton-card"
      style={{ "--card-index": index } as CSSProperties}
      aria-hidden="true"
    >
      <div className="skeleton-stage shimmer" />
      <div className="product-card-body">
        <div className="skeleton-line w-40 shimmer" />
        <div className="skeleton-line w-75 lg shimmer" />
        <div className="skeleton-line w-50 shimmer" />
        <div className="skeleton-row">
          <div className="skeleton-line w-45 lg shimmer" />
          <div className="skeleton-line w-35 shimmer" />
        </div>
        <div className="skeleton-line w-full shimmer" />
        <div className="skeleton-btn shimmer" />
      </div>
    </div>
  );
}
