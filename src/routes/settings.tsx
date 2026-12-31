import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Database,
  Cpu,
  Globe,
  ShieldCheck,
  Download,
  RotateCcw,
  Check,
  Lock,
  AlertCircle,
  AlertTriangle,
  Copy,
  Flame,
} from "lucide-react";
import { useState } from "react";
import { Shell, PageTitle } from "@/components/dealpilot";
import { checkDatabase, describeError } from "@/lib/dealpilot/persistence";
import {
  checkLiveProviderStatusFn,
  checkOllamaHealthFn,
  warmUpOllamaFn,
} from "@/lib/dealpilot/server-fns";
import { getSupabase, isSupabaseConfigured } from "@/lib/supabase";
import { HOSTED_DEMO, HOSTED_DEMO_MESSAGE } from "@/lib/dealpilot/deployment";
import { pageHead } from "@/lib/dealpilot/meta";

export const Route = createFileRoute("/settings")({
  head: () =>
    pageHead(
      "Settings",
      "Review DealPilot connectivity, local Ollama setup, live India API status and safety boundaries.",
    ),
  component: Settings,
});

function CopyBlock({ label, command }: { label: string; command: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="copy-cmd-box">
      <div className="copy-cmd-head">
        <span>{label}</span>
        <button
          type="button"
          className="text-button"
          aria-label={`Copy ${label}`}
          onClick={() => {
            void navigator.clipboard?.writeText(command).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            });
          }}
        >
          {copied ? <Check size={12} /> : <Copy size={12} />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <code>{command}</code>
    </div>
  );
}

function Settings() {
  return (
    <Shell>
      <PageTitle
        eyebrow="EXPLICIT BY DEFAULT"
        title="Your workspace. Your integrations."
        description="See exactly what is connected. Local-only AI, optional free-tier live search, no cloud LLMs or hidden charges."
      />
      <div className="settings-grid">
        <section className="settings-card">
          <span className="settings-icon-wrap">
            <Cpu size={22} />
          </span>
          <h2>Local AI Agent (Ollama)</h2>
          {HOSTED_DEMO ? <p role="status">{HOSTED_DEMO_MESSAGE}</p> : <OllamaCheck />}
          <div className="settings-info">
            <code>POST http://127.0.0.1:11434/api/chat</code>
            <p>
              Loopback-only server adapter tuned for RTX 3050 6 GB (<code>num_ctx: 4096</code>,{" "}
              <code>think: false</code>, stream disabled). Never exposes Ollama publicly or sends
              browser-to-model requests.
            </p>
          </div>
          <h3>Official install &amp; pull (manual — requires your confirmation)</h3>
          <CopyBlock
            label="Windows official installer (winget)"
            command="winget install --id Ollama.Ollama -e"
          />
          <CopyBlock
            label="Pull Qwen3:4b (~2.5 GB disk, ~4.5–5.5 GB VRAM)"
            command="ollama pull qwen3:4b"
          />
          <CopyBlock label="Verify local tags endpoint" command="ollama list" />
        </section>

        <section className="settings-card">
          <span className="settings-icon-wrap">
            <Globe size={22} />
          </span>
          <h2>Live India Provider (INR)</h2>
          {HOSTED_DEMO ? (
            <p role="status">Live search is disabled in the hosted showcase.</p>
          ) : (
            <LiveProviderCheck />
          )}
          <div className="settings-info">
            <strong>Permitted API options researched for India (INR)</strong>
            <ul className="api-compare-list">
              <li>
                <strong>SerpApi Google Shopping (wired):</strong> 250 free searches/mo, no card
                needed, <code>gl=in</code> INR prices.
              </li>
              <li>
                <strong>SearchAPI.io (alternative):</strong> 100 free requests, dedicated Flipkart +
                Google Shopping India engines.
              </li>
              <li>
                <strong>Amazon Creators API (official):</strong> Free after Associates approval,
                requires 10 qualifying sales / 30 days.
              </li>
            </ul>
          </div>
          <p className="muted-note">
            Live search snippets are always marked <strong>Unverified live listing</strong> with
            unknown stock and coupon terms. Zero restricted-site scraping.
          </p>
        </section>

        <section className="settings-card settings-span-2">
          <span className="settings-icon-wrap">
            <Database size={22} />
          </span>
          <h2>Supabase connectivity</h2>
          {isSupabaseConfigured ? (
            <DatabaseCheck />
          ) : (
            <p role="status">
              Supabase is not configured. The demo uses bundled sample data and does not save
              personal information.
            </p>
          )}
          <div className="settings-actions">
            <a className="secondary-button" href="/downloads/schema.sql" download>
              <Download size={15} />
              Review proposed schema
            </a>
            <a className="secondary-button" href="/downloads/seed.sql" download>
              <Download size={15} />
              Review seed data
            </a>
          </div>
        </section>
      </div>

      <section className="trust-panel">
        <span className="trust-icon">
          <ShieldCheck size={22} />
        </span>
        <div>
          <h3>Safety boundaries aren&apos;t optional.</h3>
          <p>
            No secrets in the browser. No Lovable Cloud, Gemini, or paid AI services. Strict tool
            allowlist (<code>searchProducts</code>, <code>getStoreOffers</code>), prompt-injection
            neutralization, and 100% deterministic price math &amp; ranking.
          </p>
        </div>
      </section>
    </Shell>
  );
}

function OllamaCheck() {
  const [warming, setWarming] = useState(false);
  const [warmMsg, setWarmMsg] = useState("");
  const check = useQuery({
    queryKey: ["ollama-health"],
    queryFn: () => checkOllamaHealthFn({ data: {} }),
    retry: false,
  });
  const status = check.data;
  const badgeClass =
    status?.status === "connected"
      ? status.loadedInVram
        ? "pass-badge"
        : "warn-badge"
      : status?.status === "model_missing"
        ? "warn-badge"
        : "neutral-badge";

  const handleWarmUp = async () => {
    setWarming(true);
    setWarmMsg("Loading qwen3:4b into VRAM via bounded single-flight warm-up (up to 240s)…");
    try {
      const res = await warmUpOllamaFn({ data: {} });
      setWarmMsg(res.message);
      await check.refetch();
    } catch {
      setWarmMsg("Warm-up failed. Ensure local Ollama is running and retry.");
    } finally {
      setWarming(false);
    }
  };

  return (
    <>
      <span className={badgeClass} role="status">
        {check.isFetching
          ? "CHECKING LOOPBACK OLLAMA"
          : status?.status === "connected"
            ? status.loadedInVram
              ? `WARM IN VRAM · ${status.configuredModel}`
              : `COLD · ${status.configuredModel}`
            : status?.status === "model_missing"
              ? `MODEL MISSING · ${status.configuredModel}`
              : "DISCONNECTED — FALLBACK ACTIVE"}
      </span>
      <p>
        {warmMsg ||
          status?.message ||
          "Checking http://127.0.0.1:11434/api/tags and /api/ps. DealPilot runs deterministic fallback until Ollama and qwen3:4b are ready."}
      </p>
      {status && status.installedModels.length > 0 && (
        <dl className="table-status">
          {status.installedModels.map((m) => (
            <div key={m.name} className="table-status-row is-ready">
              <dt>
                <code>{m.name}</code>
              </dt>
              <dd>
                <Check size={13} />
                <span>
                  {m.sizeBytes !== null ? `${(m.sizeBytes / 1e9).toFixed(2)} GB` : "Installed"}
                  {m.parameterSize ? ` · ${m.parameterSize}` : ""}
                </span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="settings-actions">
        <button
          type="button"
          className="secondary-button"
          disabled={check.isFetching || warming}
          onClick={() => {
            void check.refetch();
          }}
        >
          <RotateCcw size={15} />
          Check local Ollama
        </button>
        {status?.modelAvailable && (
          <button
            type="button"
            className="secondary-button"
            disabled={warming}
            onClick={() => {
              void handleWarmUp();
            }}
          >
            <Flame size={15} />
            {warming ? "Warming up…" : status.loadedInVram ? "Keep warm (10m)" : "Warm up model"}
          </button>
        )}
      </div>
    </>
  );
}

function LiveProviderCheck() {
  const check = useQuery({
    queryKey: ["live-provider-status"],
    queryFn: () => checkLiveProviderStatusFn(),
    retry: false,
  });
  const status = check.data;
  const badgeClass =
    status?.status === "live_verified"
      ? "pass-badge"
      : status?.status === "configured_unverified"
        ? "warn-badge"
        : status?.status === "error"
          ? "fail-badge"
          : "neutral-badge";

  return (
    <>
      <span className={badgeClass} role="status">
        {check.isFetching
          ? "CHECKING SERVER ENV"
          : status?.status === "live_verified"
            ? "LIVE VERIFIED"
            : status?.status === "configured_unverified"
              ? "KEY PRESENT · NOT YET VERIFIED"
              : status?.status === "error"
                ? "PROVIDER ERROR"
                : "NOT CONFIGURED — DEMO FALLBACK"}
      </span>
      <p>
        {status?.message ??
          "Checking whether SERPAPI_API_KEY is present in the server environment (keys are never sent to the browser)."}
      </p>
      {status && (
        <ol className="setup-steps">
          {status.setupSteps.map((step, idx) => (
            <li key={idx}>{step}</li>
          ))}
        </ol>
      )}
      <button
        type="button"
        className="secondary-button"
        disabled={check.isFetching}
        onClick={() => {
          void check.refetch();
        }}
      >
        <RotateCcw size={15} />
        Recheck provider env
      </button>
    </>
  );
}

function DatabaseCheck() {
  const queryClient = useQueryClient();
  const check = useQuery({
    queryKey: ["database-status"],
    queryFn: () => checkDatabase(getSupabase()),
    retry: false,
  });
  const status = check.data;
  return (
    <>
      <span className={status?.ready ? "pass-badge" : "neutral-badge"} role="status">
        {check.isFetching
          ? "CHECKING CONNECTION"
          : !status?.connected
            ? "SUPABASE UNREACHABLE"
            : status.ready
              ? "CONNECTED AND READY"
              : "CONNECTED — TABLES NOT CREATED"}
      </span>
      <p>
        {status?.ready
          ? "The catalogue is read from your Supabase project. Signed-in visitors can save searches and evaluation runs."
          : "The assistant uses its built-in demo data until the seven DealPilot tables exist in your configured Supabase project."}
      </p>
      {check.error && <p role="alert">{describeError(check.error)}</p>}
      {status && (
        <dl className="table-status">
          {status.tables.map((t) => (
            <div key={t.table} className={`table-status-row is-${t.status}`}>
              <dt>
                <code>{t.table}</code>
              </dt>
              <dd>
                {t.status === "ready" ? (
                  <Check size={13} />
                ) : t.status === "protected" ? (
                  <Lock size={13} />
                ) : t.status === "missing" ? (
                  <AlertTriangle size={13} />
                ) : (
                  <AlertCircle size={13} />
                )}
                <span>{t.message}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <button
        type="button"
        className="secondary-button"
        disabled={check.isFetching}
        onClick={() => {
          queryClient.removeQueries({ queryKey: ["catalog"] });
          void check.refetch();
        }}
      >
        <RotateCcw size={15} />
        Check again
      </button>
    </>
  );
}
