# DealPilot

**[Try the live DealPilot showcase →](https://deal-pilot-ten.vercel.app/)** — Free interactive demo with simulated products, comparison tools, and the evaluation lab. Local Qwen3:4b and optional live SerpApi shopping search are available only in a configured local checkout; the hosted demo does not call those services or store personal data.

**DealPilot** is a transparent shopping-assistant prototype and evaluation lab. It combines deterministic price validation and ranking with optional local Qwen3:4b tool calling and a server-side India shopping search adapter. The interface includes an original, responsive editorial shopping showcase with animated tool traces and comparison stories.

## What works

| Mode             | Data and behavior                                                                                                                                           |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Demo Catalog     | 16 simulated products, four fictional stores, and 64 offers. No model or paid API required.                                                                 |
| Local AI Agent   | Qwen3:4b via Ollama, restricted to the server's loopback address. Model proposes read-only tools; deterministic validators control eligibility and pricing. |
| Live Search (IN) | Optional server-side SerpApi Google Shopping search. Returned INR listings are unverified snippets, not confirmed stock, discounts or checkout prices.      |
| Live AI Agent    | Optional Qwen3 local tool call to the live search adapter, with at most one live provider call per request.                                                 |
| Evaluation Lab   | Reproducible curated fixtures, baseline vs improved comparisons, pass/fail traces and exports.                                                              |

**Hosted showcase:** Demo Catalog, comparisons and the evaluation lab operate on bundled samples. Live search, local Ollama and personal saving are intentionally disabled. A hosted webpage cannot use the model on a visitor's laptop/server loopback. The local checkout supports the optional integrations described here.

## Run locally

Requires Bun and Node.js 22+.

```sh
bun install --frozen-lockfile

# Optional: copy .env.example to .env.local, and configure integrations.

bun --env-file=.env.local run dev --host 127.0.0.1 --port 4174
```

Without any integration settings, run `bun run dev`: demo mode still works. In Windows PowerShell, use `Copy-Item .env.example .env.local` only when no local configuration exists. Do not overwrite an existing environment file.

For local AI, install Ollama from [ollama.com](https://ollama.com/download), then run `ollama pull qwen3:4b` and verify `ollama list`. Ollama stays loopback-only. Warm-up may take time on a cold GPU; the agent reports fallback rather than inventing model execution. To enable real live search, obtain your own permitted API key from [SerpApi](https://serpapi.com/) and set `SERPAPI_API_KEY` in the server-only local environment. Live search uses quota; no automated purchases or paid-model calls are implemented.

Optional Supabase persistence uses **only** your own project's public URL and publishable key. Review `docs/sql/001_schema.sql` and `docs/sql/002_seed.sql` before applying them to an empty dedicated project. Catalogue data is read-only simulated data; account-specific runs are protected by row-level security. Never use an elevated database secret in this app. Rotate any previously exposed credentials before storing personal data or making a public release.

## Architecture

Browser (React + TypeScript, Tailwind, TanStack Start) → selected mode → deterministic engine or server-only gateway → constrained read-only tool execution → Zod output validation → offer/variant/stock/coupon eligibility → payable-now and effective-cost calculation → transparent ranking and tool traces.

- `src/lib/dealpilot/engine.ts`: deterministic query/eligibility/pricing/ranking, bounded timeouts/retries.
- `agent.ts`, `ollama.server.ts`: bounded model/tool loop, loopback-only network access, warm-up/health, allowlists.
- `live-agent.ts`, `live-provider.server.ts`: India shopping adapter with uncertainty and anomaly labels.
- `src/routes`: assistant, comparison, evaluation lab, settings, saved activity.
- `src/components/motion-showcase.tsx`: interactive Ask / Research / Compare visual narrative. Controls respect reduced motion.
- `docs/PHASE2.md`: local integration verification and design details.

## Test and release

```sh
bun run test
bunx tsc --noEmit
bun run lint
bun run build
```

Verified on the local integration build: 82 tests passed, typecheck and production build successful. A local Qwen3/SerpApi integration run returned six unverified shopping snippets. Curated evaluation: improved 14/14 vs baseline 7/14, which is **fixture coverage, not a claim of real-world model accuracy**.

For deployment without secrets or personal data:

```sh
bun run build:hosted
```

This forces the public showcase profile and clears integration environment values at build time.

For a no-cost personal Vercel Hobby project, import this GitHub repository, choose TanStack Start, use `bun install --frozen-lockfile` and `bun run build:vercel`, and leave all integration environment variables unset. `vercel.json` provides these commands and the build script explicitly selects the Nitro `vercel` preset. Refer to [TanStack Start on Vercel](https://vercel.com/docs/frameworks/full-stack/tanstack-start). The existing Nitro Cloudflare Worker output includes a generated deployment configuration under `.output/server/wrangler.json`. See [Nitro Cloudflare deployment guide](https://nitro.build/deploy/providers/cloudflare). Do not configure SerpApi, Supabase or Ollama credentials on the hosted showcase. Hosting account and publication require separate setup. Public deployment should be on a no-cost tier, and the hosted link should be smoke-tested rather than represented as a working local AI backend.

## Limitations

No checkout, scraping, hidden cloud LLM, auto-purchases or confirmed retail stock. Product drawings/fixtures are illustrative; live listings are external snippets. The local model is not hosted publicly. Database account persistence is optional and requires reviewing RLS and rotating any exposed credentials. Evaluation claims apply only to the explicit sample cases.

See `docs/walkthrough.md` for a quick demo sequence.
