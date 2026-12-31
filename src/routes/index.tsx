import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Bot,
  Check,
  ChevronDown,
  Cpu,
  Flame,
  Globe,
  Info,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
  X,
} from "lucide-react";
import { Shell, ProductCard, ProductCardSkeleton, money } from "@/components/dealpilot";
import { LiveListingCard } from "@/components/live-listing-card";
import { MotionShowcase } from "@/components/motion-showcase";
import { defaultConstraints, runAgent } from "@/lib/dealpilot/engine";
import { pageHead } from "@/lib/dealpilot/meta";
import { AgentOrb, AgentWorkflow } from "@/components/agent-workflow";
import { CatalogSource, SaveStatus } from "@/components/save-status";
import { catalogQuery, useSave } from "@/hooks/use-supabase";
import { catalogProvider } from "@/lib/dealpilot/catalog";
import { saveRun } from "@/lib/dealpilot/persistence";
import {
  checkOllamaHealthFn,
  getHostedCapabilitiesFn,
  runAgentServerFn,
  warmUpOllamaFn,
} from "@/lib/dealpilot/server-fns";
import { getSupabase } from "@/lib/supabase";
import { normalizeHostedQuery } from "@/lib/dealpilot/hosted-shared";
import { HOSTED_DEMO, HOSTED_DEMO_MESSAGE } from "@/lib/dealpilot/deployment";
import type {
  AgentRunMeta,
  ExecutionMode,
  LiveListing,
  Run,
  ToolActivity,
} from "@/lib/dealpilot/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const Route = createFileRoute("/")({
  validateSearch: (
    s: Record<string, unknown>,
  ): { q?: string; payment?: string; mode?: ExecutionMode } => ({
    ...(typeof s["q"] === "string" ? { q: s["q"] } : {}),
    ...(typeof s["payment"] === "string" ? { payment: s["payment"] } : {}),
    ...(s["mode"] === "demo" ||
    s["mode"] === "agent" ||
    s["mode"] === "live" ||
    s["mode"] === "live-agent"
      ? { mode: s["mode"] }
      : {}),
  }),
  head: () =>
    pageHead(
      "Shopping Assistant",
      "Find your next purchase with transparent, tested shopping tools.",
    ),
  component: Shopping,
});

const DEFAULT_QUERY = "Find a phone under ₹35,000 with a good camera and battery";

const modeOptions: { id: ExecutionMode; label: string; desc: string; icon: typeof Terminal }[] = [
  { id: "demo", label: "Demo Catalog", desc: "Deterministic rules · zero model", icon: Terminal },
  { id: "agent", label: "Local AI Agent", desc: "Ollama Qwen3:4b · catalog tools", icon: Cpu },
  { id: "live", label: "Live Search (IN)", desc: "Direct SerpApi · unverified", icon: Globe },
  {
    id: "live-agent",
    label: "Live AI Agent",
    desc: "Ollama Qwen3:4b + SerpApi tool",
    icon: Sparkles,
  },
];

function Shopping() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const hostedCapabilities = useQuery({
    queryKey: ["hosted-capabilities"],
    queryFn: () => getHostedCapabilitiesFn(),
    enabled: HOSTED_DEMO,
    retry: false,
    staleTime: 60_000,
  });
  const hostedLive = HOSTED_DEMO && Boolean(hostedCapabilities.data?.live);
  const hostedModel = hostedLive && Boolean(hostedCapabilities.data?.model);
  const mode: ExecutionMode = HOSTED_DEMO
    ? search.mode === "demo"
      ? "demo"
      : search.mode === "live-agent" && hostedModel
        ? "live-agent"
        : hostedLive
          ? "live"
          : "demo"
    : (search.mode ?? "demo");
  const hostedLiveMode = HOSTED_DEMO && mode !== "demo";
  const hostedPending = HOSTED_DEMO && hostedCapabilities.isPending;
  const hostedRequestRef = useRef(0);
  const [input, setInput] = useState(search.q ?? "");
  const [run, setRun] = useState<Run | null>(null);
  const [meta, setMeta] = useState<AgentRunMeta | null>(null);
  const [liveListings, setLiveListings] = useState<LiveListing[]>([]);
  const [busy, setBusy] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [warming, setWarming] = useState(false);
  const [warmNote, setWarmNote] = useState("");
  const [showTrace, setShowTrace] = useState(false);
  const [error, setError] = useState("");
  const [activity, setActivity] = useState<ToolActivity[]>([]);
  const queryClient = useQueryClient();
  const catalog = useQuery({ ...catalogQuery, enabled: false });
  const usesOllama = !HOSTED_DEMO && (mode === "agent" || mode === "live-agent");
  const ollamaHealth = useQuery({
    queryKey: ["ollama-health"],
    queryFn: () => checkOllamaHealthFn({ data: {} }),
    enabled: usesOllama,
    retry: false,
    staleTime: 15_000,
  });
  const { state: saveState, save } = useSave();
  // Only searches the visitor asks for are saved, never the example shown on load.
  const requested = useRef(false);
  const runIdRef = useRef(0);

  useEffect(() => {
    if (!busy) {
      setElapsedSec(0);
      return;
    }
    const startedAt = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.round((Date.now() - startedAt) / 100) / 10);
    }, 200);
    return () => window.clearInterval(id);
  }, [busy]);

  const cancelCurrent = () => {
    runIdRef.current += 1;
    hostedRequestRef.current += 1;
    setBusy(false);
    setError("Request cancelled. You can adjust your query or switch to Demo Catalog.");
  };

  const triggerWarmUp = async () => {
    setWarming(true);
    setWarmNote("Warming up qwen3:4b into VRAM (up to 240s on cold start)…");
    try {
      const res = await warmUpOllamaFn({ data: {} });
      setWarmNote(res.message);
      await ollamaHealth.refetch();
    } catch {
      setWarmNote("Warm-up request failed. Check that local Ollama is running.");
    } finally {
      setWarming(false);
    }
  };

  useEffect(() => {
    if (hostedPending) return;
    if (hostedLiveMode) {
      // Hosted live operations happen only in explicit event handlers; never the URL or mount effect.
      return;
    }
    const reqId = ++runIdRef.current;
    const isCurrent = () => runIdRef.current === reqId;
    const query = search.q ?? DEFAULT_QUERY;
    const payment = search.payment ?? "Any payment";
    const shouldSave = requested.current;
    requested.current = false;
    setBusy(true);
    setError("");
    setActivity([]);
    setLiveListings([]);
    setMeta(null);

    if (mode === "demo") {
      runAgent(
        query,
        { ...defaultConstraints, payment },
        catalogProvider(() => queryClient.fetchQuery(catalogQuery)),
        (event) => {
          if (isCurrent()) setActivity((prev) => [...prev, event]);
        },
      )
        .then((r) => {
          if (!isCurrent()) return;
          setRun(r);
          setMeta({
            requestedMode: "demo",
            engineUsed: "deterministic",
            model: null,
            fallbackReason: null,
            iterations: 0,
            toolCallsCount: r.trace.length,
            rejectedToolCalls: 0,
            promptInjectionFlags: [],
            warnings: [],
            modelNote: null,
            modelNoteVerified: true,
            totalElapsedMs: r.elapsed,
          });
          setBusy(false);
          if (shouldSave) void save(() => saveRun(getSupabase(), query, r));
        })
        .catch(() => {
          if (isCurrent()) {
            setError("Could not run the demo. Please retry.");
            setBusy(false);
          }
        });
    } else {
      runAgentServerFn({ data: { query, payment, mode } })
        .then((res) => {
          if (!isCurrent()) return;
          setRun(res.run);
          setMeta(res.meta);
          setLiveListings(res.liveListings ?? []);
          const mapped: ToolActivity[] = res.run.trace.map((t) => ({
            tool: t.tool,
            status: t.tool.includes("error") || res.run.clarification ? "error" : "success",
            detail: t.detail,
            elapsed: t.elapsed,
          }));
          setActivity(mapped);
          setBusy(false);
          if (
            shouldSave &&
            res.meta.engineUsed !== "live-api" &&
            res.meta.engineUsed !== "ollama-live"
          ) {
            void save(() => saveRun(getSupabase(), query, res.run));
          }
        })
        .catch(() => {
          if (isCurrent()) {
            setError("Server execution failed. Please retry or switch to Demo Catalog.");
            setBusy(false);
          }
        });
    }

    return () => {
      runIdRef.current += 1;
    };
  }, [search.q, search.payment, mode, queryClient, save, hostedPending, hostedLiveMode]);

  const submit = (q: string, nextMode: ExecutionMode = mode) => {
    if (hostedPending || (HOSTED_DEMO && busy)) return;
    setInput(q);
    if (HOSTED_DEMO && nextMode !== "demo") {
      if (!hostedLive || (nextMode === "live-agent" && !hostedModel)) return;
      if (!normalizeHostedQuery(q)) {
        setError("Enter a product-only query without personal details, URLs, or credentials.");
        return;
      }
      const reqId = ++hostedRequestRef.current;
      const payment = search.payment ?? "Any payment";
      setRun(null);
      setMeta(null);
      setLiveListings([]);
      setActivity([]);
      setError("");
      setBusy(true);
      void navigate({ to: ".", search: { payment, mode: nextMode } });
      void runAgentServerFn({ data: { query: q, payment, mode: nextMode } })
        .then((res) => {
          if (hostedRequestRef.current !== reqId) return;
          setRun(res.run);
          setMeta(res.meta);
          setLiveListings(res.liveListings ?? []);
          setBusy(false);
        })
        .catch(() => {
          if (hostedRequestRef.current !== reqId) return;
          setError("Hosted live search failed. No sample listings were substituted.");
          setBusy(false);
        });
      return;
    }
    hostedRequestRef.current++;
    requested.current = true;
    void navigate({
      to: ".",
      search: {
        q,
        payment: search.payment ?? "Any payment",
        mode: nextMode,
      },
    });
  };

  const switchMode = (nextMode: ExecutionMode) => {
    hostedRequestRef.current++;
    if (HOSTED_DEMO) {
      setRun(null);
      setMeta(null);
      setLiveListings([]);
      setActivity([]);
      setError("");
      setBusy(false);
    }
    void navigate({
      to: ".",
      search: {
        ...(search.q ? { q: search.q } : {}),
        payment: search.payment ?? "Any payment",
        mode: nextMode,
      },
    });
  };

  const follow = (q: string) => {
    let base = search.q ?? DEFAULT_QUERY;
    if (/under|below/i.test(q))
      base = base.replace(
        /(?:under|below|budget|less than|max)\s*₹?[\d,]+(?:\s*(?:k|thousand))?/gi,
        "",
      );
    if (/only samsung/i.test(q)) base = base.replace(/only samsung/gi, "");
    submit(base + " " + q);
  };

  useEffect(() => {
    if (hostedPending || !hostedLiveMode || hostedRequestRef.current !== 0) return;
    setBusy(false);
    setRun(null);
    setMeta(null);
    setLiveListings([]);
  }, [hostedPending, hostedLiveMode]);

  const unique =
    run?.results.filter(
      (r, i, list) => list.findIndex((x) => x.product.id === r.product.id) === i,
    ) ?? [];
  const showingLive =
    (meta?.engineUsed === "live-api" ||
      meta?.engineUsed === "ollama-live" ||
      meta?.engineUsed === "groq-live") &&
    liveListings.length > 0;

  return (
    <Shell>
      <section className="agent-hero">
        <div className="hero-intro">
          <div className="page-title">
            <div>
              <div className="eyebrow">EDITORIAL SHOPPING INTELLIGENCE</div>
              <h1>
                Shop with <em>clarity</em>, not noise.
              </h1>
              <p>
                Ask naturally, inspect every tool call, and compare true effective prices with
                transparent provenance.
              </p>
            </div>
          </div>
          <div className="hero-capabilities" aria-label="DealPilot guarantees">
            <span>
              <ShieldCheck size={12} />{" "}
              {hostedLiveMode ? "Unverified source listings" : "Verified eligibility"}
            </span>
            <span>
              <Check size={12} /> Transparent pricing
            </span>
            <span>
              <Cpu size={12} />{" "}
              {HOSTED_DEMO
                ? hostedModel
                  ? "Hosted AI optional"
                  : "Hosted shopping"
                : "Local AI via Ollama"}
            </span>
          </div>
        </div>
        {!hostedLiveMode && <AgentOrb activity={activity} busy={busy} />}
        <section className="query-panel">
          <div className="mode-switcher" role="group" aria-label="Execution mode">
            {modeOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                className={`mode-pill ${mode === opt.id ? "is-active" : ""}`}
                aria-pressed={mode === opt.id}
                disabled={
                  hostedPending ||
                  (HOSTED_DEMO &&
                    (opt.id === "agent" ||
                      (opt.id === "live" && !hostedLive) ||
                      (opt.id === "live-agent" && !hostedModel)))
                }
                title={
                  HOSTED_DEMO && opt.id === "live-agent"
                    ? "Hosted open-weight model with live search"
                    : opt.desc
                }
                onClick={() => switchMode(opt.id)}
              >
                <opt.icon size={13} />
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
          {HOSTED_DEMO && (
            <p className="hero-capabilities" role="status">
              {hostedPending
                ? "Checking hosted search availability…"
                : hostedLive
                  ? "Live search is available on explicit submission. Results are unverified; no personal saving."
                  : HOSTED_DEMO_MESSAGE}
            </p>
          )}
          <form
            className="query-form"
            onSubmit={(e) => {
              e.preventDefault();
              submit(input || DEFAULT_QUERY);
            }}
          >
            <Search size={20} />
            <input
              aria-label="Shopping query"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={DEFAULT_QUERY}
              maxLength={hostedLiveMode ? 140 : 500}
            />
            <button className="primary-button" disabled={busy || hostedPending}>
              {busy ? `Running (${elapsedSec.toFixed(1)}s)…` : "Find products"}
              <ArrowRight size={16} />
            </button>
            {busy && (usesOllama || hostedLiveMode) && (
              <button
                type="button"
                className="secondary-button"
                onClick={cancelCurrent}
                aria-label="Cancel running request"
              >
                <X size={14} />
                Cancel
              </button>
            )}
          </form>
          <div className="suggestions">
            <span>Try asking</span>
            {[
              "Phone under ₹35,000",
              "Laptop under ₹50,000",
              "Headphones with noise cancellation",
            ].map((q) => (
              <button
                key={q}
                type="button"
                disabled={hostedPending || (HOSTED_DEMO && busy)}
                onClick={() => submit(q)}
              >
                {q}
                <ArrowUpRight size={12} />
              </button>
            ))}
          </div>
        </section>
      </section>

      {usesOllama && ollamaHealth.data && (
        <section className="ollama-bar" aria-label="Local model status">
          <span
            className={
              ollamaHealth.data.loadedInVram
                ? "pass-badge"
                : ollamaHealth.data.modelAvailable
                  ? "warn-badge"
                  : "neutral-badge"
            }
          >
            <Flame size={11} />
            {ollamaHealth.data.loadedInVram
              ? `WARM IN VRAM · ${ollamaHealth.data.configuredModel}`
              : ollamaHealth.data.modelAvailable
                ? `COLD · ${ollamaHealth.data.configuredModel}`
                : "OLLAMA UNAVAILABLE"}
          </span>
          <span className="ollama-bar-msg">{warmNote || ollamaHealth.data.message}</span>
          {ollamaHealth.data.modelAvailable && !ollamaHealth.data.loadedInVram && (
            <button
              type="button"
              className="secondary-button"
              disabled={warming}
              onClick={() => {
                void triggerWarmUp();
              }}
            >
              <Flame size={13} />
              {warming ? "Warming up…" : "Warm up model"}
            </button>
          )}
        </section>
      )}

      {meta && (meta.requestedMode !== "demo" || meta.warnings.length > 0) && (
        <section className="agent-meta-strip" aria-label="Execution telemetry">
          <div className="meta-strip-head">
            <span
              className={
                meta.engineUsed === "ollama"
                  ? "pass-badge"
                  : meta.engineUsed === "live-api" ||
                      meta.engineUsed === "ollama-live" ||
                      meta.engineUsed === "groq-live"
                    ? "warn-badge"
                    : "neutral-badge"
              }
            >
              {meta.engineUsed === "ollama"
                ? `OLLAMA · ${meta.model ?? "qwen3:4b"}`
                : meta.engineUsed === "groq-live"
                  ? "HOSTED AI + LIVE · " + (meta.model ?? "open-weight model")
                  : meta.engineUsed === "live-unavailable"
                    ? "LIVE SEARCH UNAVAILABLE"
                    : meta.engineUsed === "ollama-live"
                      ? `OLLAMA + LIVE · ${meta.model ?? "qwen3:4b"}`
                      : meta.engineUsed === "live-api"
                        ? "LIVE API · UNVERIFIED SNIPPETS"
                        : meta.engineUsed === "deterministic-fallback"
                          ? "DETERMINISTIC FALLBACK"
                          : "DETERMINISTIC ENGINE"}
            </span>
            <span className="meta-strip-stats mono-num">
              {meta.iterations > 0 ? `${meta.iterations} iter · ` : ""}
              {meta.toolCallsCount} tool calls
              {meta.rejectedToolCalls > 0 ? ` · ${meta.rejectedToolCalls} blocked` : ""} ·{" "}
              {meta.totalElapsedMs.toFixed(1)} ms
            </span>
          </div>
          {meta.fallbackReason && (
            <p className="meta-strip-note">
              <Info size={14} />
              <span>{meta.fallbackReason}</span>
            </p>
          )}
          {meta.promptInjectionFlags.length > 0 && (
            <p className="meta-strip-warn">
              <AlertTriangle size={14} />
              <span>
                Neutralized suspicious instructions in catalog text:{" "}
                {meta.promptInjectionFlags.join(", ")}.
              </span>
            </p>
          )}
          {meta.modelNote && meta.modelNoteVerified && (
            <p className="meta-strip-model">
              <Sparkles size={14} />
              <span>{meta.modelNote}</span>
            </p>
          )}
          {meta.warnings.map((w, i) => (
            <p className="meta-strip-note" key={i}>
              <AlertTriangle size={14} />
              <span>{w}</span>
            </p>
          ))}
        </section>
      )}

      {!hostedLiveMode && !hostedPending && <AgentWorkflow activity={activity} busy={busy} />}
      <SaveStatus state={saveState} />
      {error && (
        <div role="alert" className="notice">
          {error}
        </div>
      )}

      {hostedPending ? (
        <div className="empty-state" role="status">
          Checking hosted search availability…
        </div>
      ) : hostedLiveMode && !showingLive ? (
        <div className="empty-state" role="status">
          <Search size={28} />
          <h2>
            {busy
              ? "Searching live listings…"
              : meta
                ? "No live listings returned"
                : "Search current India listings"}
          </h2>
          <p>
            {meta?.fallbackReason ??
              (busy
                ? "Waiting for the permitted shopping API."
                : "Submit a product query above. Listed prices are unverified; availability and checkout costs may differ.")}
          </p>
          {meta && (
            <p>
              No simulated offers are substituted. Select Demo Catalog explicitly for sample data.
            </p>
          )}
        </div>
      ) : run?.clarification ? (
        <div className="empty-state">
          <Bot size={32} />
          <h2>A little more detail, please.</h2>
          <p>{run.clarification}</p>
        </div>
      ) : showingLive ? (
        <>
          <div className="results-heading">
            <div>
              <h2>
                Live India search results <span>{liveListings.length}</span>
              </h2>
              <p>
                Permitted API snippets in INR — stock, shipping, and coupon terms may be unknown.
                Verify at merchant before checkout.{" "}
                {hostedLiveMode && "Ranked by listed price, with anomalies or unknown prices last."}
              </p>
              <span className="warn-badge">
                <AlertTriangle size={11} />
                UNVERIFIED LIVE LISTINGS
              </span>
            </div>
            <button type="button" className="text-button" onClick={() => setShowTrace(!showTrace)}>
              <Terminal size={15} />
              View tool activity
              <ChevronDown size={14} />
            </button>
          </div>
          <div className="product-grid">
            {liveListings.map((listing) => (
              <LiveListingCard key={listing.id} listing={listing} />
            ))}
          </div>
        </>
      ) : (
        <>
          <div className="results-heading">
            <div>
              <h2>
                Recommended for you <span>{unique.length}</span>
              </h2>
              <p>Exact variants. Validated offers. Ranked by effective cost.</p>
              <CatalogSource source={catalog.data?.source} />
            </div>
            <button type="button" className="text-button" onClick={() => setShowTrace(!showTrace)}>
              <Terminal size={15} />
              View tool activity
              <ChevronDown size={14} />
            </button>
          </div>
          <div className="filter-row">
            <SlidersHorizontal size={16} />
            {run?.constraints.budget && (
              <span className="filter-chip">Under {money(run.constraints.budget)}</span>
            )}
            {run?.constraints.features.map((f) => (
              <span className="filter-chip" key={f}>
                {f}
              </span>
            ))}
            {run?.constraints.brand && <span className="filter-chip">{run.constraints.brand}</span>}
            {(() => {
              const quickBrand =
                run?.constraints.category === "laptop"
                  ? "Lenovo"
                  : run?.constraints.category === "headphones"
                    ? "Sony"
                    : "Samsung";
              return (
                <button
                  type="button"
                  className="filter-option"
                  onClick={() => follow(`Only ${quickBrand}`)}
                >
                  Only {quickBrand}
                </button>
              );
            })()}
            <button type="button" className="filter-option" onClick={() => follow("Under ₹30,000")}>
              Under ₹30,000
            </button>
            <button
              type="button"
              aria-label="Reset filters"
              className="icon-button"
              onClick={() => submit(DEFAULT_QUERY, mode)}
            >
              <RotateCcw size={14} />
            </button>
            <div className="payment-select">
              <Select
                value={search.payment ?? "Any payment"}
                onValueChange={(payment) => {
                  requested.current = true;
                  void navigate({ to: ".", search: { ...search, payment, mode } });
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
          </div>
          {showTrace && (
            <section className="trace-panel" aria-label="Observable tool activity">
              <div className="trace-panel-head">
                <h3>Observable tool activity</h3>
                <span className="neutral-badge">{run?.elapsed.toFixed(1)} ms total</span>
              </div>
              <div className="trace-list">
                {run?.trace.map((t, i) => (
                  <div className="trace-row" key={i}>
                    <code>{t.tool}</code>
                    <span className="trace-detail">{t.detail}</span>
                    <small>{t.elapsed.toFixed(2)} ms</small>
                  </div>
                ))}
              </div>
              {run && run.rejected.length > 0 && (
                <>
                  <h4>Excluded offers ({run.rejected.length})</h4>
                  <div className="trace-rejected">
                    {run.rejected.map((r) => (
                      <p key={r.offer.id}>
                        <strong>{r.offer.store}</strong> / {r.offer.productId}:{" "}
                        <span>{r.reasons.join(", ")}</span>
                      </p>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
          {busy ? (
            <div className="product-grid" role="status" aria-label="Running shopping tools">
              {[0, 1, 2].map((i) => (
                <ProductCardSkeleton key={i} index={i} />
              ))}
            </div>
          ) : unique.length ? (
            <div
              className="product-grid"
              key={`${search.q ?? "default"}-${search.payment ?? "any"}-${mode}`}
            >
              {unique.slice(0, 6).map((r, i) => (
                <ProductCard
                  key={r.product.id}
                  result={r}
                  index={i}
                  onCompare={() => {
                    void navigate({
                      to: "/compare",
                      search: { product: r.product.id, payment: search.payment ?? "Any payment" },
                    });
                  }}
                />
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <Search size={28} />
              <h2>No verified matches</h2>
              <p>Try a higher budget or fewer features. We never invent an offer.</p>
            </div>
          )}
        </>
      )}

      <MotionShowcase onRunSample={(q) => submit(q, "demo")} />

      <section className="trust-panel">
        <span className="trust-icon">
          <ShieldCheck size={23} />
        </span>
        <div>
          <h3>A recommendation is only as good as its evidence.</h3>
          <p>
            We check stock, exact variants, shipping, and discount eligibility before ranking an
            offer.
          </p>
        </div>
        <button
          type="button"
          className="text-button"
          onClick={() => {
            void navigate({ to: "/evaluations" });
          }}
        >
          Put it to the test
          <ArrowRight size={15} />
        </button>
      </section>
      <div className="disclaimer">
        <Check size={14} />
        {HOSTED_DEMO ? "No public local-machine access" : "Loopback-only local AI"} <span>·</span>
        <Check size={14} />
        No auto-purchases<span>·</span>
        <Check size={14} />
        {hostedModel ? "Optional hosted open-weight AI" : "No cloud LLM calls"}
      </div>
    </Shell>
  );
}
