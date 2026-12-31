import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  GitCompareArrows,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

interface SpiralItem {
  id: string;
  name: string;
  brand: string;
  variant: string;
  samplePrice: string;
  tag: string;
  features: string[];
  tone: "sage" | "sand" | "teal" | "ink";
}

// Explicitly illustrative sample records mirroring DealPilot's simulated catalog fixtures.
const spiralItems: SpiralItem[] = [
  {
    id: "samsung-a55",
    name: "Samsung Galaxy A55",
    brand: "Samsung",
    variant: "8 GB / 128 GB",
    samplePrice: "₹28,999",
    tag: "Sample effective",
    features: ["Camera", "Battery", "5G"],
    tone: "teal",
  },
  {
    id: "pixel-8a",
    name: "Google Pixel 8a",
    brand: "Google",
    variant: "8 GB / 128 GB",
    samplePrice: "₹31,999",
    tag: "Sample effective",
    features: ["Camera", "5G"],
    tone: "sand",
  },
  {
    id: "oneplus-nord",
    name: "OnePlus Nord 4",
    brand: "OnePlus",
    variant: "8 GB / 128 GB",
    samplePrice: "₹26,999",
    tag: "Sample effective",
    features: ["Battery", "Gaming", "5G"],
    tone: "sage",
  },
  {
    id: "nothing-2a",
    name: "Nothing Phone (2a)",
    brand: "Nothing",
    variant: "8 GB / 128 GB",
    samplePrice: "₹22,999",
    tag: "Sample effective",
    features: ["Battery", "5G"],
    tone: "ink",
  },
];

const compareLayers = [
  {
    step: "01",
    label: "Listed sticker price",
    value: "₹30,699",
    detail: "TechNest · Samsung Galaxy A55 (8 GB / 128 GB)",
    tone: "layer-base",
  },
  {
    step: "02",
    label: "Shipping & valid coupon",
    value: "− ₹1,200",
    detail: "Free shipping · Coupon unexpired & above ₹10,000 minimum",
    tone: "layer-discount",
  },
  {
    step: "03",
    label: "Payable today (budget check)",
    value: "₹29,499",
    detail: "Used for strict <= ₹35,000 budget validation",
    tone: "layer-payable",
  },
  {
    step: "04",
    label: "Effective cost & provenance",
    value: "₹28,999",
    detail: "Includes ₹500 eventual cashback · Simulated fixture v1",
    tone: "layer-effective",
  },
];

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

export function MotionShowcase({ onRunSample }: { onRunSample?: (query: string) => void }) {
  const sectionRef = useRef<HTMLElement | null>(null);
  const askRef = useRef<HTMLElement | null>(null);
  const researchRef = useRef<HTMLElement | null>(null);
  const compareRef = useRef<HTMLElement | null>(null);

  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [activeChapter, setActiveChapter] = useState<0 | 1 | 2>(0);
  const [progress, setProgress] = useState(0);
  const [activeSpiralIdx, setActiveSpiralIdx] = useState(0);
  const [peelOpen, setPeelOpen] = useState(false);
  const [visibleChapters, setVisibleChapters] = useState<boolean[]>([true, false, false]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  // Scroll-progress choreography driven via rAF — pauses cleanly when requested or reduced motion.
  useEffect(() => {
    const section = sectionRef.current;
    if (!section) return;

    if (paused || reducedMotion) {
      setProgress(1);
      setVisibleChapters([true, true, true]);
      return;
    }

    let rafId = 0;
    const update = () => {
      rafId = 0;
      const rect = section.getBoundingClientRect();
      const vh = window.innerHeight || 900;
      const total = Math.max(1, rect.height - vh * 0.4);
      const raw = clamp01((vh * 0.65 - rect.top) / total);
      setProgress(raw);
      if (raw < 0.36) setActiveChapter(0);
      else if (raw < 0.7) setActiveChapter(1);
      else setActiveChapter(2);
    };

    const onScroll = () => {
      if (!rafId) rafId = window.requestAnimationFrame(update);
    };

    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [paused, reducedMotion]);

  // IntersectionObserver reveals each chapter gently without jarring jumps.
  useEffect(() => {
    const targets = [askRef.current, researchRef.current, compareRef.current];
    if (paused || reducedMotion) {
      setVisibleChapters([true, true, true]);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        setVisibleChapters((prev) => {
          const next = [...prev];
          entries.forEach((entry) => {
            const idx = targets.indexOf(entry.target as HTMLElement);
            if (idx !== -1 && entry.isIntersecting) next[idx] = true;
          });
          return next;
        });
      },
      { threshold: 0.16, rootMargin: "0px 0px -60px 0px" },
    );
    targets.forEach((el) => {
      if (el) observer.observe(el);
    });
    return () => observer.disconnect();
  }, [paused, reducedMotion]);

  const jumpTo = (idx: 0 | 1 | 2) => {
    setActiveChapter(idx);
    const el = [askRef.current, researchRef.current, compareRef.current][idx];
    el?.scrollIntoView({
      behavior: paused || reducedMotion ? "auto" : "smooth",
      block: "center",
    });
  };

  // Derive individual chapter progress curves (0..1)
  const pAsk = paused || reducedMotion ? 1 : clamp01(progress / 0.38);
  const pSpiral = paused || reducedMotion ? 0.65 : clamp01((progress - 0.22) / 0.45);
  const pCompare = peelOpen || paused || reducedMotion ? 1 : clamp01((progress - 0.56) / 0.36);

  const styleVars = {
    "--story-p": progress.toFixed(4),
    "--p-ask": pAsk.toFixed(4),
    "--p-spiral": pSpiral.toFixed(4),
    "--p-compare": pCompare.toFixed(4),
  } as CSSProperties;

  return (
    <section
      ref={sectionRef}
      className={`story-showcase ${paused ? "motion-paused" : ""}`}
      style={styleVars}
      aria-label="How DealPilot works: Ask, Research, Compare"
    >
      <div className="story-header">
        <div>
          <span className="eyebrow">HOW DEALPILOT THINKS</span>
          <h2 className="story-title">
            Three quiet steps from <em>question</em> to clarity.
          </h2>
          <p className="story-subtitle">
            Illustrative showcase of the same deterministic pipeline powering your live searches.
          </p>
        </div>
        <div className="story-controls">
          <div className="chapter-pills" role="tablist" aria-label="Story chapters">
            {(["Ask", "Research", "Compare"] as const).map((label, i) => (
              <button
                key={label}
                type="button"
                role="tab"
                aria-selected={activeChapter === i}
                className={`chapter-pill ${activeChapter === i ? "is-active" : ""}`}
                onClick={() => jumpTo(i as 0 | 1 | 2)}
              >
                <span>0{i + 1}</span>
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="story-motion-btn"
            aria-pressed={paused}
            aria-label={paused ? "Resume scroll choreography" : "Pause scroll choreography"}
            onClick={() => setPaused((v) => !v)}
          >
            {paused ? <Play size={13} /> : <Pause size={13} />}
            <span>{paused ? "Resume" : "Pause"}</span>
          </button>
        </div>
      </div>

      {/* Continuous scroll-progress spine */}
      <div className="story-rail" aria-hidden="true">
        <div className="story-rail-fill" />
      </div>

      {/* CHAPTER 01: ASK — Emerging Dimensional Aperture Core */}
      <article
        ref={askRef}
        className={`story-chapter chapter-ask ${visibleChapters[0] ? "is-visible" : ""}`}
        aria-labelledby="chapter-ask-heading"
      >
        <div className="chapter-copy">
          <span className="chapter-num">01 / Ask</span>
          <h3 id="chapter-ask-heading">
            Natural intent opens into <em>locked</em> constraints.
          </h3>
          <p>
            Whether routed to our deterministic parser or local Qwen3:4b via Ollama, every request
            is converted into explicit, auditable boundaries before a single offer is considered.
          </p>
          <div className="constraint-preview" aria-label="Example parsed constraints">
            <span>category: phone</span>
            <span>max: ₹35,000</span>
            <span>brand: Samsung</span>
            <span>features: camera, battery</span>
          </div>
          {onRunSample && (
            <button
              type="button"
              className="text-button chapter-cta"
              onClick={() =>
                onRunSample("Find a Samsung phone under ₹35,000 with a good camera and battery")
              }
            >
              Try this query above <ArrowRight size={14} />
            </button>
          )}
        </div>

        <div className="chapter-visual aperture-stage" aria-hidden="true">
          <div className="aperture-glow" />
          <div className="aperture-shell shell-outer" />
          <div className="aperture-shell shell-mid" />
          <div className="aperture-shell shell-inner" />
          <div className="aperture-core">
            <Sparkles size={26} strokeWidth={1.5} />
          </div>
          <span className="stage-caption">ILLUSTRATIVE · APERTURE CORE</span>
        </div>
      </article>

      {/* CHAPTER 02: RESEARCH — Fluid Spiral Unfurl of Sample Product Cards */}
      <article
        ref={researchRef}
        className={`story-chapter chapter-research ${visibleChapters[1] ? "is-visible" : ""}`}
        aria-labelledby="chapter-research-heading"
      >
        <div className="chapter-copy">
          <span className="chapter-num">02 / Research</span>
          <h3 id="chapter-research-heading">
            Verified specs unfurl across a <em>spiral</em> of options.
          </h3>
          <p>
            Read-only catalog tools (<code>searchProducts</code>, <code>getStoreOffers</code>)
            gather candidate products and isolate untrusted text. Select any sample card to bring it
            forward.
          </p>
          <div className="spiral-selector" role="group" aria-label="Select illustrative product">
            {spiralItems.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                className={`spiral-dot-btn ${activeSpiralIdx === idx ? "is-active" : ""}`}
                aria-pressed={activeSpiralIdx === idx}
                onClick={() => setActiveSpiralIdx(idx)}
              >
                {item.brand}
              </button>
            ))}
          </div>
        </div>

        <div className="chapter-visual spiral-stage">
          <div className="spiral-track">
            {spiralItems.map((item, idx) => {
              const offset = idx - activeSpiralIdx;
              const cardStyle = {
                "--spiral-idx": idx,
                "--spiral-offset": offset,
                "--spiral-abs": Math.abs(offset),
              } as CSSProperties;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`spiral-card tone-${item.tone} ${activeSpiralIdx === idx ? "is-focused" : ""}`}
                  style={cardStyle}
                  onClick={() => setActiveSpiralIdx(idx)}
                  aria-label={`Inspect illustrative sample ${item.name}`}
                >
                  <span className="spiral-card-badge">ILLUSTRATIVE SAMPLE</span>
                  <strong>{item.name}</strong>
                  <small>{item.variant}</small>
                  <div className="spiral-card-features">
                    {item.features.map((f) => (
                      <span key={f}>
                        <Check size={10} />
                        {f}
                      </span>
                    ))}
                  </div>
                  <div className="spiral-card-price">
                    <span>{item.tag}</span>
                    <b>{item.samplePrice}</b>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </article>

      {/* CHAPTER 03: COMPARE — Lookbook Peel / Unfurl Layers */}
      <article
        ref={compareRef}
        className={`story-chapter chapter-compare ${visibleChapters[2] ? "is-visible" : ""}`}
        aria-labelledby="chapter-compare-heading"
      >
        <div className="chapter-copy">
          <span className="chapter-num">03 / Compare</span>
          <h3 id="chapter-compare-heading">
            Peel back the sticker to see the <em>real</em> price.
          </h3>
          <p>
            Coupons, shipping, card eligibility, and eventual cashback are kept strictly separate so
            payable-today budget rules are never bypassed. Live API snippets remain clearly labeled
            unverified.
          </p>
          <div className="chapter-actions">
            <button
              type="button"
              className="secondary-button"
              aria-pressed={peelOpen}
              onClick={() => setPeelOpen((v) => !v)}
            >
              {peelOpen ? "Stack layers" : "Unfurl all layers"}
            </button>
            <Link to="/compare" className="primary-button">
              <GitCompareArrows size={15} />
              Open full compare
            </Link>
          </div>
        </div>

        <div className={`chapter-visual peel-stage ${peelOpen ? "is-open" : ""}`}>
          <div className="peel-stack">
            {compareLayers.map((layer, idx) => (
              <div
                key={layer.step}
                className={`peel-sheet ${layer.tone}`}
                style={{ "--layer-idx": idx } as CSSProperties}
              >
                <div className="peel-sheet-head">
                  <span className="peel-step">{layer.step}</span>
                  <span className="peel-label">{layer.label}</span>
                  <strong className="mono-num">{layer.value}</strong>
                </div>
                <p>{layer.detail}</p>
              </div>
            ))}
          </div>
          <div className="peel-provenance">
            <ShieldCheck size={13} />
            <span>Sample breakdown · Simulated fixture v1 (never live checkout prices)</span>
          </div>
        </div>
      </article>
    </section>
  );
}
